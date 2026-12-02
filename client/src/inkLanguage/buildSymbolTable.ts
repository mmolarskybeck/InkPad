// Error-tolerant Ink symbol scanner.
// See docs/structural-assistance-spec.md §Foundation.
//
// Runs on the main thread, debounced. Intentionally a line/pattern scan —
// not a full parser. The goal is "find declared sections in a broken file,"
// not perfect semantic analysis.

import type {
  InkSymbol,
  InkVariableSymbol,
  SymbolRange,
  SymbolTableResult,
} from "./inkSymbols";

// --- Scan patterns ---
// Match inkjs's identifier ranges without loading the compiler into the scanner.
// Ink allows leading digits as long as the identifier is not entirely numeric.
const INK_NAME_CHARACTERS = [
  "A-Za-z_\\u0080-\\u024F", // Latin
  "\\u0370-\\u0373\\u0376-\\u0377\\u0386\\u0388-\\u038A\\u038C\\u038E-\\u03A1\\u03A3-\\u03FF", // Greek
  "\\u0400-\\u0481\\u048A-\\u04FF", // Cyrillic
  "\\u0531-\\u0556\\u0561-\\u0587\\u058F", // Armenian
  "\\u0590-\\u05FF\\u0600-\\u06FF", // Hebrew and Arabic
  "\\u4E00-\\u9FFF\\uAC00-\\uD7AF", // Chinese and Korean
].join("");
const INK_NAME = `(?=[0-9]*[${INK_NAME_CHARACTERS}])[0-9${INK_NAME_CHARACTERS}]+`;
const FLOW_PARAMETERS = String.raw`[ \t]*(\([^=]*?\))?`;

/** Regular and function knots both begin with two or more equals signs. */
const KNOT_RE = new RegExp(String.raw`^[ \t]*={2,}[ \t]*(?:(function)[ \t]+)?(${INK_NAME})${FLOW_PARAMETERS}`);

/**
 * `= name` — stitch. The `(?!=)` prevents matching `==` or `===` (which start
 * with `=` but are immediately followed by another `=`).
 */
const STITCH_RE = new RegExp(String.raw`^[ \t]*=(?!=)[ \t]*(${INK_NAME})${FLOW_PARAMETERS}`);

/** Lines that open a block comment (simplified: assumes `/*` is near line start). */
const BLOCK_COMMENT_OPEN_RE = /^\s*\/\*/;
const BLOCK_COMMENT_CLOSE = "*/";
const LINE_COMMENT_RE = /^\s*\/\//;

/**
 * Pure declarations that do not produce story output and do not count as
 * "top-level content" for the missing-starting-divert diagnostic.
 */
const DECLARATION_RE = /^\s*(VAR|LIST|CONST|EXTERNAL|INCLUDE)\b/i;

/** `VAR name = ...` — mutable story variable. */
const VAR_RE = /^\s*VAR\s+([A-Za-z_]\w*)/;

/** `CONST name = ...` — compile-time constant. */
const CONST_RE = /^\s*CONST\s+([A-Za-z_]\w*)/;

/** `EXTERNAL name(...)` — externally bound function. */
const EXTERNAL_RE = /^\s*EXTERNAL\s+([A-Za-z_]\w*)\s*\(/;

/** `LIST name = a, (b), c = 3` — list declaration plus its items. */
const LIST_RE = /^\s*LIST\s+([A-Za-z_]\w*)\s*=\s*(.*)$/;

const LIST_ITEM_NAME_RE = /^[A-Za-z_]\w*$/;

/** Strip surrounding whitespace/parentheses and an optional `= <number>` value. */
function normalizeListItem(entry: string): string {
  return entry
    .trim()
    .replace(/^\(/, "")
    .replace(/\)$/, "")
    .trim()
    .replace(/\s*=\s*-?\d+$/, "")
    .trim();
}

function makeRange(lineNumber: number, line: string): SymbolRange {
  return {
    startLineNumber: lineNumber,
    startColumn: 1,
    endLineNumber: lineNumber,
    endColumn: line.length + 1,
  };
}

/**
 * Scan `source` for Ink structural declarations and return an `InkSymbol[]`
 * plus metadata needed for custom diagnostics.
 *
 * The scanner is tolerant: it continues past syntax errors and produces a
 * best-effort index so that editor features keep working on broken files.
 */
export function buildSymbolTable(source: string, fileId: string): SymbolTableResult {
  const lines = source.split("\n");
  const symbols: InkSymbol[] = [];
  const variables: InkVariableSymbol[] = [];

  let inBlockComment = false;
  // Path of the most recently opened knot or function knot (for stitch parentage).
  let currentKnotPath: string | null = null;
  // Set to true once we see any knot/function declaration.
  let seenFirstDeclaration = false;
  let hasTopLevelContent = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNumber = i + 1;

    // --- Block comment tracking ---
    if (inBlockComment) {
      if (line.includes(BLOCK_COMMENT_CLOSE)) inBlockComment = false;
      continue;
    }
    if (BLOCK_COMMENT_OPEN_RE.test(line)) {
      if (!line.includes(BLOCK_COMMENT_CLOSE)) inBlockComment = true;
      continue;
    }

    // --- Line comments ---
    if (LINE_COMMENT_RE.test(line)) continue;

    // --- Variable, constant, external and list declarations ---
    const varMatch = line.match(VAR_RE);
    if (varMatch) {
      variables.push({
        name: varMatch[1],
        kind: "var",
        fileId,
        range: makeRange(lineNumber, line),
      });
      continue;
    }

    const constMatch = line.match(CONST_RE);
    if (constMatch) {
      variables.push({
        name: constMatch[1],
        kind: "const",
        fileId,
        range: makeRange(lineNumber, line),
      });
      continue;
    }

    const externalMatch = line.match(EXTERNAL_RE);
    if (externalMatch) {
      variables.push({
        name: externalMatch[1],
        kind: "external",
        fileId,
        range: makeRange(lineNumber, line),
      });
      continue;
    }

    const listMatch = line.match(LIST_RE);
    if (listMatch) {
      const listName = listMatch[1];
      const range = makeRange(lineNumber, line);
      variables.push({ name: listName, kind: "list", fileId, range });

      for (const entry of listMatch[2].split(",")) {
        const itemName = normalizeListItem(entry);
        if (!LIST_ITEM_NAME_RE.test(itemName)) continue;
        variables.push({
          name: itemName,
          kind: "list-item",
          listName,
          fileId,
          range,
        });
      }
      continue;
    }

    // --- Regular or function knot ---
    const knotMatch = line.match(KNOT_RE);
    if (knotMatch && (knotMatch[1] || knotMatch[2] !== "function")) {
      const [, functionKeyword, name, parameters] = knotMatch;
      symbols.push({
        name,
        kind: functionKeyword ? "function" : "knot",
        hasParameters: Boolean(parameters),
        path: name,
        fileId,
        range: makeRange(lineNumber, line),
      });
      currentKnotPath = name;
      seenFirstDeclaration = true;
      continue;
    }

    // --- Stitch ---
    const stitchMatch = line.match(STITCH_RE);
    if (stitchMatch) {
      const name = stitchMatch[1];
      const parentPath = currentKnotPath ?? undefined;
      const path = parentPath ? `${parentPath}.${name}` : name;
      symbols.push({
        name,
        kind: "stitch",
        hasParameters: Boolean(stitchMatch[2]),
        path,
        parentPath,
        fileId,
        range: makeRange(lineNumber, line),
      });
      continue;
    }

    // --- Top-level content detection ---
    // Any non-empty, non-comment, non-declaration line before the first
    // knot/function declaration counts as top-level content. This means
    // the story has something to show when it starts.
    if (!seenFirstDeclaration) {
      const trimmed = line.trim();
      if (trimmed.length > 0 && !DECLARATION_RE.test(trimmed)) {
        hasTopLevelContent = true;
      }
    }
  }

  return { symbols, variables, hasTopLevelContent, fileId };
}
