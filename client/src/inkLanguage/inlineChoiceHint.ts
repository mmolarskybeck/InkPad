import type { InkCompilerMessage } from "@/types/worker-messages";

const INLINE_CHOICE_ERROR_RE = /^(?:Divert target not found:|Empty diverts \(->\) are only valid on choices$|Expected end of line but saw )/;
const INLINE_CHOICE_RE = /([ \t]+)(\++|\*+)[ \t]*\[[^\]\r\n]+\][ \t]*->/;
const NON_PROSE_START_RE = /^\s*(?:[+*~=\-#{}]|(?:VAR|CONST|LIST|EXTERNAL|INCLUDE)\b|TODO:)/;
const UNEXPECTED_LINE_TAIL_RE = /^Expected end of line but saw '(.*)'$/;

export function getInlineChoiceHint(
  diagnostic: InkCompilerMessage,
  source: string,
): InkCompilerMessage["hint"] {
  if (diagnostic.type !== "error" || !diagnostic.line || !INLINE_CHOICE_ERROR_RE.test(diagnostic.message)) {
    return undefined;
  }

  // Mask comments, strings and escaped characters without shifting line or column offsets.
  const maskedSource = source.replace(
    /\\[^\r\n]|"(?:\\[^\r\n]|[^"\\\r\n])*"|\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/g,
    (match) => match.replace(/[^\r\n]/g, " "),
  );
  const line = maskedSource.split(/\r\n?|\n/)[diagnostic.line - 1];
  if (!line || NON_PROSE_START_RE.test(line)) return undefined;

  const choice = INLINE_CHOICE_RE.exec(line);
  if (!choice) return undefined;

  const prose = line.slice(0, choice.index).trim();
  if (!prose || /[#{}]|->/.test(prose)) return undefined;

  const originalLine = source.split(/\r\n?|\n/)[diagnostic.line - 1];
  const marker = choice.index + choice[1].length;
  const indent = originalLine.match(/^[ \t]*/)?.[0] ?? "";
  let choiceLine = originalLine.slice(marker).trimEnd();
  const unexpectedTail = UNEXPECTED_LINE_TAIL_RE.exec(diagnostic.message)?.[1];
  if (unexpectedTail && choiceLine.endsWith(unexpectedTail)) {
    choiceLine = choiceLine.slice(0, -unexpectedTail.length).trimEnd();
  }
  return {
    message: "Choices must start on their own line.",
    example: `${originalLine.slice(0, marker).trimEnd()}\n${indent}${choiceLine}`,
  };
}
