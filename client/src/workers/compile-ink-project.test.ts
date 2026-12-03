import { readFileSync } from "node:fs";
import path from "node:path";
import { Story } from "inkjs";
import { describe, expect, it } from "vitest";
import type { CompilerResponse } from "@/types/worker-messages";
import { compileInkProject } from "./compile-ink-project";

const fixturesDir = path.resolve(process.cwd(), "client/src/workers/__fixtures__/inkjs-diagnostics");

function readFixture(name: string) {
  return readFileSync(path.join(fixturesDir, name), "utf8");
}

function compileFixture(
  entryFile: string,
  files: Record<string, string> = { [entryFile]: readFixture(entryFile) },
): CompilerResponse {
  return compileInkProject({
    type: "compile",
    requestId: `fixture-${entryFile}`,
    entryFile,
    files,
  });
}

describe("compileInkProject", () => {
  it("compiles an entry file with an INCLUDE from the virtual file map", () => {
    const response = compileInkProject({
      type: "compile",
      requestId: "include-test",
      entryFile: "main.ink",
      files: {
        "main.ink": "INCLUDE chapter.ink\n-> chapter",
        "chapter.ink": "=== chapter ===\nIncluded works.\n-> END",
      },
    });

    expect(response.type).toBe("compile-success");
    if (response.type !== "compile-success") return;

    const story = new Story(response.storyJson);
    expect(story.Continue().trim()).toBe("Included works.");
  });

  it("compiles a project-root INCLUDE for a path-shaped file name", () => {
    const response = compileInkProject({
      type: "compile",
      requestId: "path-include-test",
      entryFile: "main.ink",
      files: {
        "main.ink": "INCLUDE chapters/one.ink\n-> chapter",
        "chapters/one.ink": "=== chapter ===\nIncluded path works.\n-> END",
      },
    });

    expect(response.type).toBe("compile-success");
    if (response.type !== "compile-success") return;

    const story = new Story(response.storyJson);
    expect(story.Continue().trim()).toBe("Included path works.");
  });

  it("can ignore unresolved INCLUDE directives for the current single-file editor", () => {
    const response = compileInkProject({
      type: "compile",
      requestId: "single-file-include",
      entryFile: "story.ink",
      unresolvedIncludePolicy: "ignore",
      files: {
        "story.ink": [
          "INCLUDE chapters/opening.ink",
          "This still compiles.",
          "-> END",
        ].join("\n"),
      },
    });

    expect(response.type).toBe("compile-success");
    if (response.type !== "compile-success") return;

    expect(response.warnings).toEqual([
      {
        fileId: "story.ink",
        line: 1,
        message: "INCLUDE chapters/opening.ink is recognized but ignored until multi-file support is available.",
        type: "info",
      },
    ]);
    const story = new Story(response.storyJson);
    expect(story.Continue().trim()).toBe("This still compiles.");
  });

  it("preserves real INCLUDE resolution when the included file exists", () => {
    const response = compileInkProject({
      type: "compile",
      requestId: "resolved-include",
      entryFile: "main.ink",
      unresolvedIncludePolicy: "ignore",
      files: {
        "main.ink": "INCLUDE chapter.ink\n-> chapter",
        "chapter.ink": "=== chapter ===\nIncluded still works.\n-> END",
      },
    });

    expect(response.type).toBe("compile-success");
    if (response.type !== "compile-success") return;

    expect(response.warnings).toEqual([]);
    const story = new Story(response.storyJson);
    expect(story.Continue().trim()).toBe("Included still works.");
  });

  it("returns a useful error when the entry file is missing", () => {
    const response = compileInkProject({
      type: "compile",
      requestId: "missing-entry",
      entryFile: "main.ink",
      files: {
        "chapter.ink": "Chapter",
      },
    });

    expect(response).toMatchObject({
      type: "compile-error",
      requestId: "missing-entry",
      errors: [{
        message: 'Entry file "main.ink" was not found in this project.',
        type: "error",
      }],
    });
  });

  it("locates a missing INCLUDE in a reachable file and ignores comment and detached-file matches", () => {
    const response = compileFixture("main.ink", {
      "main.ink": "// INCLUDE opening.ink\nINCLUDE chapters/one.ink\n-> END",
      "chapters/one.ink": "/*\nINCLUDE opening.ink\n*/\nINCLUDE opening.ink // required",
      "detached.ink": "INCLUDE opening.ink",
    });

    expect(response).toMatchObject({
      type: "compile-error",
      errors: [{
        fileId: "chapters/one.ink",
        line: 4,
        message: "Cannot locate opening.ink. Are you trying a relative import ? This is not yet implemented.",
        type: "error",
        hint: { message: "Add opening.ink to this project or update the INCLUDE path." },
      }],
    });
  });

  it("omits the source location when reachable INCLUDE directives request the same missing file", () => {
    const response = compileFixture("main.ink", {
      "main.ink": "INCLUDE one.ink\nINCLUDE two.ink\n-> END",
      "one.ink": "INCLUDE opening.ink",
      "two.ink": "INCLUDE main.ink\nINCLUDE opening.ink",
    });

    expect(response).toEqual({
      type: "compile-error",
      requestId: "fixture-main.ink",
      errors: [{
        locationUnknown: true,
        message: "Cannot locate opening.ink. Are you trying a relative import ? This is not yet implemented.",
        type: "error",
        hint: { message: "Add opening.ink to this project or update the INCLUDE path." },
      }],
    });
  });

  it("keeps the missing INCLUDE hint when source lookup finds no directive", () => {
    // inkjs accepts this Unicode line separator in a path, but the lookup's
    // single-line pattern skips the directive that leads to the nested file.
    const chapter = "chapters\u2028one.ink";
    const response = compileFixture("main.ink", {
      "main.ink": `INCLUDE ${chapter}\n-> END`,
      [chapter]: "INCLUDE opening.ink",
    });

    expect(response).toMatchObject({
      type: "compile-error",
      errors: [{
        locationUnknown: true,
        message: "Cannot locate opening.ink. Are you trying a relative import ? This is not yet implemented.",
        hint: { message: "Add opening.ink to this project or update the INCLUDE path." },
      }],
    });
  });

  it.each([
    ['"Hello, {not valid!}"', 1, `Expected some kind of logic, conditional or sequence within braces: { ... } but saw 'not valid!}"'`, "Check the expression or conditional inside the braces."],
    ["{ not valid!:\n    Hello\n}", 1, "Expected some kind of logic, conditional or sequence within braces: { ... } but saw 'not valid!:'", "Check the expression or conditional inside the braces."],
    ['VAR flag = true\n"Hello, {flag: world"', 2, "Expected closing brace '}' for inline logic but saw end of line", "Check where this brace block closes."],
    ["Text {not valid!}", 1, "Expected some kind of logic, conditional or sequence within braces: { ... } but saw 'not valid!}'", "Check the expression or conditional inside the braces."],
    ["Text { /* } */", 1, "Expected some kind of logic, conditional or sequence within braces: { ... } but saw end of line", "Check where this brace block closes."],
    ["* {true [Go]", 1, "Expected closing '}' for choice condition but saw '[Go]'", "Check where this brace block closes."],
    ["{ true:\n- One\n- Two", 4, "Expected closing brace '}' for inline logic but saw end of line", "Check where this brace block closes."],
  ])("adds source-aware brace guidance for %j", (source, line, message, hint) => {
    const response = compileFixture("main.ink", {
      "main.ink": "INCLUDE chapter.ink\n-> END",
      "chapter.ink": `${source}\n-> END`,
    });

    expect(response.type).toBe("compile-error");
    if (response.type !== "compile-error") return;

    expect(response.errors).toContainEqual({
      fileId: "chapter.ink",
      line,
      message,
      type: "error",
      hint: { message: hint },
    });
  });

  it.each([
    ["inside", "Divert target not found: '-> inside'", "-> inside"],
    ["", "Empty diverts (->) are only valid on choices", "->"],
    ["inside extra", "Expected end of line but saw 'extra'", "-> inside"],
  ])("adds line-break guidance to the original compiler error for %j", (target, message, exampleDivert) => {
    const fileId = "chapters/inline-choice.ink";
    const source = readFixture("inline-choice.ink").replace("-> inside", `-> ${target}`.trimEnd());
    const response = compileFixture("main.ink", {
      "main.ink": `INCLUDE ${fileId}\n-> END`,
      [fileId]: `\n${source}`,
    });

    expect(response).toMatchObject({
      type: "compile-error",
      errors: [{
        fileId,
        line: 2,
        message,
        type: "error",
        hint: {
          message: "Choices must start on their own line.",
          example: `The door creaks open.\n+ [Go inside] ${exampleDivert}`,
        },
      }],
    });
  });

  it("compiles the corrected example when its target exists", () => {
    const fileId = "inline-choice.ink";
    const initial = compileFixture(fileId);
    expect(initial.type).toBe("compile-error");
    if (initial.type !== "compile-error") return;

    const { hint } = initial.errors[0];
    expect(hint).toBeDefined();
    const corrected = compileFixture(fileId, {
      [fileId]: `${hint?.example}\n=== inside ===\n-> END`,
    });
    expect(corrected.type).toBe("compile-success");
    if (corrected.type !== "compile-success") return;
    const story = new Story(corrected.storyJson);
    story.ContinueMaximally();
    expect(story.currentChoices.map((choice) => choice.text)).toEqual(["Go inside"]);
  });

  it.each([
    "One plus two is 1 + 2. -> inside",
    "+ [Go inside] -> inside",
    "The door creaks open. \\+ [Go inside] -> inside",
    'She said "Open. + [Go inside] -> inside". -> inside',
    "The door creaks /* + [Go inside] -> inside */ open. -> inside",
    "The door creaks /*\nOpen. + [Go inside] -> inside\n*/ open. -> inside",
    "The door creaks open. -> inside // + [Go inside] -> inside",
  ])("leaves unrelated errors alone for %j", (source) => {
    const response = compileFixture("main.ink", { "main.ink": source });

    expect(response.type).toBe("compile-error");
    if (response.type === "compile-error") {
      expect(response.errors.length).toBeGreaterThan(0);
      expect(response.errors.some((error) => error.hint)).toBe(false);
    }
  });

  it("snapshots normalized inkjs diagnostic messages from fixture programs", () => {
    const responses = [
      compileFixture("missing-divert-target.ink"),
      compileFixture("empty-choice.ink"),
      compileFixture("todo-author-warning.ink"),
      compileFixture("include-missing-target.ink"),
      compileFixture("included-file-error.ink", {
        "included-file-error.ink": readFixture("included-file-error.ink"),
        "chapters/broken.ink": readFixture("chapters/broken.ink"),
      }),
    ].map((response) => (
      response.type === "compile-error"
        ? {
            type: response.type,
            requestId: response.requestId,
            errors: response.errors,
          }
        : {
            type: response.type,
            requestId: response.requestId,
            warnings: response.warnings,
          }
    ));

    expect(responses).toMatchInlineSnapshot(`
      [
        {
          "errors": [
            {
              "fileId": "missing-divert-target.ink",
              "line": 1,
              "message": "Divert target not found: '-> missing_target'",
              "type": "error",
            },
          ],
          "requestId": "fixture-missing-divert-target.ink",
          "type": "compile-error",
        },
        {
          "requestId": "fixture-empty-choice.ink",
          "type": "compile-success",
          "warnings": [
            {
              "fileId": "empty-choice.ink",
              "line": 2,
              "message": "Choice is completely empty. Interpretting as a default fallback choice. Add a divert arrow to remove this warning: * ->",
              "type": "warning",
            },
          ],
        },
        {
          "requestId": "fixture-todo-author-warning.ink",
          "type": "compile-success",
          "warnings": [
            {
              "fileId": "todo-author-warning.ink",
              "line": 1,
              "message": "TODO: Tighten this scene.",
              "type": "info",
            },
          ],
        },
        {
          "errors": [
            {
              "fileId": "include-missing-target.ink",
              "hint": {
                "message": "Add chapters/missing.ink to this project or update the INCLUDE path.",
              },
              "line": 1,
              "message": "Cannot locate chapters/missing.ink. Are you trying a relative import ? This is not yet implemented.",
              "type": "error",
            },
          ],
          "requestId": "fixture-include-missing-target.ink",
          "type": "compile-error",
        },
        {
          "errors": [
            {
              "fileId": "chapters/broken.ink",
              "line": 2,
              "message": "Divert target not found: '-> nowhere'",
              "type": "error",
            },
          ],
          "requestId": "fixture-included-file-error.ink",
          "type": "compile-error",
        },
      ]
    `);
  });
});
