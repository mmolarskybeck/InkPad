import * as ink from "inkjs/full";
import { getInlineChoiceHint } from "@/inkLanguage/inlineChoiceHint";
import type {
  CompilerCompileRequest,
  CompilerResponse,
  InkCompilerMessage,
} from "@/types/worker-messages";

const BRACE_CONTENT_ERROR = /^Expected some kind of logic, conditional or sequence within braces: \{ \.\.\. \}(?= but saw |$)/;
const BRACE_CLOSING_ERROR = /^Expected (?:closing brace '}' for inline logic|closing '}' for choice condition)(?= but saw |$)/;
const MISSING_INCLUDE_ERROR = /^Cannot locate (.+)\. Are you trying a relative import \? This is not yet implemented\.$/;

export function compileInkProject(
  request: CompilerCompileRequest,
): CompilerResponse {
  const { requestId, entryFile, files, unresolvedIncludePolicy = "strict" } = request;
  const collectedErrors: InkCompilerMessage[] = [];
  let source: string | undefined;

  try {
    source = files[entryFile];
    if (typeof source !== "string") {
      throw new Error(`Entry file "${entryFile}" was not found in this project.`);
    }

    if (unresolvedIncludePolicy === "ignore") {
      const prepared = ignoreUnresolvedIncludes(source, entryFile, files);
      source = prepared.source;
      collectedErrors.push(...prepared.messages);
    }

    const options = new ink.CompilerOptions(
      entryFile,
      [],
      false,
      (message: string, errorType: unknown) => {
        // inkjs ErrorType enum (compiler/Parser/ErrorType):
        //   Author = 0, Warning = 1, Error = 2
        // Author/TODO messages were previously mislabeled as errors because
        // only `=== 1` (Warning) was checked; everything else fell to "error".
        let type: InkCompilerMessage["type"];
        if (errorType === 0) {
          type = "info";       // Author / TODO message
        } else if (errorType === 1) {
          type = "warning";
        } else {
          type = "error";
        }
        const diagnostic = normalizeInkCompilerMessage(message, type);
        const diagnosticSource = files[diagnostic.fileId ?? entryFile];
        const hint = typeof diagnosticSource === "string"
          ? getInlineChoiceHint(diagnostic, diagnosticSource) ?? getBraceHint(diagnostic, diagnosticSource)
          : undefined;
        collectedErrors.push(hint ? { ...diagnostic, hint } : diagnostic);
      },
      new ink.JsonFileHandler(files),
    );

    const compiledStory = new ink.Compiler(source, options).Compile();
    const fatalErrors = collectedErrors.filter((error) => error.type === "error");

    if (fatalErrors.length > 0) {
      return {
        type: "compile-error",
        requestId,
        errors: collectedErrors,
      };
    }

    const storyJson = compiledStory.ToJson();
    if (typeof storyJson !== "string") {
      throw new Error("Failed to serialize story to JSON");
    }

    return {
      type: "compile-success",
      requestId,
      storyJson,
      warnings: collectedErrors.filter((error) => error.type === "warning" || error.type === "info"),
    };
  } catch (error) {
    const fatalErrors = collectedErrors.filter((item) => item.type === "error");
    const message = error instanceof Error ? error.message : "Unknown error";
    const missingInclude = getMissingIncludeDiagnostic(message, entryFile, source, files);

    return {
      type: "compile-error",
      requestId,
      errors: missingInclude
        ? [...collectedErrors, missingInclude]
        : fatalErrors.length > 0
          ? collectedErrors
          : [{ message, type: "error" }],
    };
  }
}

function stripInkComments(source: string): string {
  // Ink removes comments before parsing, preserving the original line numbers.
  return source.replace(/\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, (comment) =>
    comment.replace(/[^\r\n]/g, ""),
  );
}

function getBraceHint(
  diagnostic: InkCompilerMessage,
  source: string,
): InkCompilerMessage["hint"] {
  const { type, line, message } = diagnostic;
  if (type !== "error" || !line) return undefined;

  const expectsClosing = BRACE_CLOSING_ERROR.test(message);
  if (!expectsClosing && !BRACE_CONTENT_ERROR.test(message)) return undefined;

  const lines = stripInkComments(source)
    .replace(/\\[^\r\n]/g, "")
    .split(/\r\n?|\n/);
  const openings: number[] = [];
  let closesBlockOpenedOnLine = false;
  for (let index = 0; index < lines.length; index++) {
    const lineNumber = index + 1;
    for (const brace of lines[index].match(/[{}]/g) ?? []) {
      if (brace === "{") {
        openings.push(lineNumber);
      } else if (openings.pop() === line) {
        closesBlockOpenedOnLine = true;
      }
    }
  }

  if (openings.includes(line) || (expectsClosing && openings.some((opening) => opening < line))) {
    return { message: "Check where this brace block closes." };
  }
  if (closesBlockOpenedOnLine) {
    return { message: "Check the expression or conditional inside the braces." };
  }
  return undefined;
}

function getMissingIncludeDiagnostic(
  message: string,
  entryFile: string,
  entrySource: string | undefined,
  files: Record<string, string>,
): InkCompilerMessage | undefined {
  const missingPath = MISSING_INCLUDE_ERROR.exec(message)?.[1];
  if (!missingPath || entrySource === undefined) return undefined;

  const visited = new Set([entryFile]);
  const pending = [{ fileId: entryFile, source: entrySource }];
  const matches: { fileId: string; line: number }[] = [];
  for (const { fileId, source } of pending) {
    stripInkComments(source).split(/\r\n?|\n/).forEach((line, index) => {
      // Match the exact path passed by inkjs to the project file handler.
      const includePath = /^[ \t]*INCLUDE[ \t]*(.+?)[ \t]*$/.exec(line)?.[1];
      if (includePath === missingPath) {
        matches.push({ fileId, line: index + 1 });
      } else if (includePath && Object.prototype.hasOwnProperty.call(files, includePath) && !visited.has(includePath)) {
        visited.add(includePath);
        pending.push({ fileId: includePath, source: files[includePath] });
      }
    });
  }

  return {
    message,
    type: "error",
    ...(matches.length === 1 ? matches[0] : { locationUnknown: true }),
    hint: { message: `Add ${missingPath} to this project or update the INCLUDE path.` },
  };
}

function ignoreUnresolvedIncludes(
  source: string,
  entryFile: string,
  files: Record<string, string>,
): { source: string; messages: InkCompilerMessage[] } {
  const messages: InkCompilerMessage[] = [];

  const preparedSource = source.replace(/^([ \t]*INCLUDE\b[^\r\n]*)(\r?\n|$)/gm, (match, includeLine: string, lineEnding: string, offset: number) => {
    const includePath = includeLine.trim().replace(/^INCLUDE\s+/i, "").trim();

    if (Object.prototype.hasOwnProperty.call(files, includePath)) {
      return match;
    }

    messages.push({
      fileId: entryFile,
      line: source.slice(0, offset).split("\n").length,
      message: `INCLUDE ${includePath} is recognized but ignored until multi-file support is available.`,
      type: "info",
    });

    // Preserve line numbers for downstream inkjs diagnostics.
    return lineEnding;
  });

  return {
    source: preparedSource,
    messages,
  };
}

function normalizeInkCompilerMessage(
  message: string,
  type: InkCompilerMessage["type"],
): InkCompilerMessage {
  let fileId: string | undefined;
  let line: number | undefined;
  let cleanMessage = message;

  const lineMatch = message.match(/\bline\s+(\d+):/i);
  if (lineMatch) {
    line = Number(lineMatch[1]);
    fileId = message.match(/'([^']+)'\s+line\s+\d+:/i)?.[1];

    cleanMessage = message
      .replace(/^(?:ERROR|WARNING):\s*(?:'[^']+'\s+)?line\s+\d+:\s*/i, "")
      .replace(/^(TODO|FIXME):\s*(?:'[^']+'\s+)?line\s+\d+:\s*/i, "$1: ")
      .trimStart();
  }

  return {
    message: cleanMessage,
    type,
    ...(fileId ? { fileId } : {}),
    ...(line ? { line } : {}),
  };
}
