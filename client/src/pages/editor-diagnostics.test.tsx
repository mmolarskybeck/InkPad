import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Story } from "inkjs";
import { Compiler } from "inkjs/full";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "@/App";
import { setAnalyticsEnabled } from "@/lib/analytics";
import { projectSaveSnapshot } from "@/lib/editor-project";
import { FileOperations } from "@/lib/file-operations";
import { compileInkScript } from "@/lib/ink-compiler";
import { createSingleFileProject } from "@/lib/ink-project";
import { compileInkProject } from "@/workers/compile-ink-project";

vi.mock("@/lib/ink-compiler", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/ink-compiler")>(),
  compileInkScript: vi.fn(),
}));

beforeEach(async () => {
  const createRange = document.createRange.bind(document);
  vi.spyOn(document, "createRange").mockImplementation(() => Object.assign(createRange(), {
    getClientRects: () => [],
    getBoundingClientRect: () => new DOMRect(),
  }));
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("localStorage", window.sessionStorage);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.startsWith("(min-width:"),
    addEventListener() {},
    removeEventListener() {},
  }));
  localStorage.clear();
  setAnalyticsEnabled(false);
  localStorage.setItem("inkpad/first-edit-saved-details-seen", "1");
  FileOperations.resetForTests();
  await FileOperations.init();
  const project = createSingleFileProject({
    name: "Story",
    fileName: "story.ink",
    content: "Opening\n-> END",
  });
  const snapshot = projectSaveSnapshot(project, {});
  await FileOperations.saveFile(snapshot.fileName, snapshot.content, snapshot.settings);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(compileInkScript).mockReset();
  FileOperations.resetForTests();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

function compileDraft(input: Parameters<typeof compileInkScript>[0], requestId = "") {
  const source = typeof input === "string" ? input : input.files[input.entryFile];
  const runtimeStory = new Compiler(source).Compile();
  const compiledJson = runtimeStory.ToJson();
  if (typeof compiledJson !== "string") throw new Error("Could not serialize test story");
  return { requestId, runtimeStory, compiledJson, errors: [], knots: [] };
}

async function mountEditor() {
  vi.mocked(compileInkScript).mockImplementation(async (...args) => compileDraft(...args));
  render(<App />);
  const input = await screen.findByRole("textbox", { name: "Ink editor for story.ink" });
  await screen.findByText("No variables declared");
  return { input, view: EditorView.findFromDOM(input)! };
}

it("runs the latest draft when the shortcut beats the buffered edit", async () => {
  const { input, view } = await mountEditor();
  let finishRun: (() => void) | undefined;
  vi.mocked(compileInkScript).mockImplementationOnce((...args) => new Promise((resolve) => {
    finishRun = () => resolve(compileDraft(...args));
  }));

  act(() => {
    view.focus();
    const opening = view.state.doc.line(1);
    view.dispatch({
      changes: { from: opening.from, to: opening.to, insert: "Latest opening" },
      userEvent: "input.type",
    });
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
  });
  expect(finishRun).toBeDefined();
  // Keep the Run in flight past CodeMirror's 120 ms change-emission timer.
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 150)); });
  await act(async () => { finishRun?.(); });
  expect(within(document.querySelector<HTMLElement>(".story-preview-copy")!).getByText("Latest opening")).toBeInTheDocument();
});

it("keeps the empty Variables panel neutral while its only compile error is deferred", async () => {
  const { view } = await mountEditor();
  vi.mocked(compileInkScript).mockImplementationOnce(async (_input, requestId = "") => ({
    requestId,
    runtimeStory: null,
    errors: [{ fileId: "story.ink", line: 2, message: "Empty divert", type: "error" }],
    knots: [],
  }));

  act(() => {
    view.focus();
    const divert = view.state.doc.line(2);
    view.dispatch({
      changes: { from: divert.from, to: divert.to, insert: "-> " },
      selection: { anchor: divert.from + 3 },
      userEvent: "input.type",
    });
    view.dispatch({ ...view.state.replaceSelection(" "), userEvent: "input.type" });
  });
  const dock = within(screen.getByRole("region", { name: "Problems and inspectors dock" }));
  expect(await dock.findAllByText("Editing…", {}, { timeout: 3000 })).not.toHaveLength(0);
  expect(dock.getAllByText("Waiting for a successful compile")).not.toHaveLength(0);
  expect(screen.queryAllByText("Unavailable until errors are fixed")).toHaveLength(0);

  act(() => view.dispatch({ selection: { anchor: 0 } }));
  expect(dock.getAllByText("Unavailable until errors are fixed")).not.toHaveLength(0);
});

async function renderProjectWithCompiler(files: Record<string, string>) {
  const project = createSingleFileProject({ name: "Story", fileName: "story.ink", content: "" });
  project.files = Object.fromEntries(Object.entries(files).map(([fileId, content]) => [fileId, { content }]));
  const snapshot = projectSaveSnapshot(project, {});
  await FileOperations.saveFile(snapshot.fileName, snapshot.content, snapshot.settings);

  vi.mocked(compileInkScript).mockImplementation(async (input, requestId = "") => {
    if (typeof input === "string") throw new Error("Expected a project compile");
    const response = compileInkProject({ ...input, requestId, type: "compile" });
    const messages = response.type === "compile-error" ? response.errors : response.warnings ?? [];
    return {
      requestId,
      runtimeStory: response.type === "compile-success" ? new Story(response.storyJson) : null,
      compiledJson: response.type === "compile-success" ? response.storyJson : undefined,
      errors: messages.map((item) => ({ ...item, line: item.line ?? 1 })),
      knots: [],
    };
  });
  render(<StrictMode><App /></StrictMode>);
}

async function mountProjectWithCompiler(files: Record<string, string>) {
  await renderProjectWithCompiler(files);
  const input = await screen.findByRole("textbox", { name: "Ink editor for story.ink" });
  const dock = within(screen.getByRole("region", { name: "Problems and inspectors dock" }));
  const [list] = await dock.findAllByRole("list", { name: "Problems" });
  return { problems: within(list), view: EditorView.findFromDOM(input)! };
}

it("applies an included file’s divert fix from Problems as one undoable edit", async () => {
  const chapter = "=== opening ===\n-> tavern.bartendr\n\n=== tavern ===\nFirst floor\n-> END\n= bartender\n-> END";
  const { problems, view } = await mountProjectWithCompiler({
    "story.ink": "INCLUDE chapter.ink\n-> opening",
    "chapter.ink": chapter,
  });

  const fix = await problems.findByRole("button", { name: "Change to tavern.bartender" });
  const row = within(fix.closest("li")!);
  expect(row.getByText("Divert target not found: '-> tavern.bartendr'")).toBeInTheDocument();
  expect(row.getByText("chapter.ink:2")).toBeInTheDocument();
  expect(row.queryByRole("button", { name: "Create stitch bartendr in tavern" })).toBeNull();

  fireEvent.click(fix);
  const fixedChapter = chapter.replace("tavern.bartendr", "tavern.bartender");
  const targetStart = chapter.indexOf("tavern.bartendr");
  const chapterEditor = await screen.findByRole("textbox", { name: "Ink editor for chapter.ink" });
  await waitFor(() => expect(view.state.doc.toString()).toBe(fixedChapter));
  expect(chapterEditor).toHaveFocus();
  expect(view.state.selection.main.head).toBe(targetStart + "tavern.bartender".length);

  fireEvent.keyDown(chapterEditor, { key: "Enter", metaKey: true });
  await waitFor(() => expect(compileInkScript).toHaveBeenLastCalledWith(expect.objectContaining({
    files: {
      "story.ink": "INCLUDE chapter.ink\n-> opening",
      "chapter.ink": fixedChapter,
    },
  }), expect.any(String)));

  act(() => { undo(view); });
  expect(view.state.doc.toString()).toBe(chapter);
  expect(view.state.selection.main.head).toBe(targetStart);
});

it("offers DONE for an inkjs loose-end warning", async () => {
  const source = "-> opening\n=== opening ===\nThe door creaks.";
  const { problems, view } = await mountProjectWithCompiler({ "story.ink": source });

  const fix = await problems.findByRole("button", { name: "Add -> DONE" });
  expect(within(fix.closest("li")!).getByText(
    "Apparent loose end exists where the flow runs out. Do you need a '-> DONE' statement, choice or divert?",
  )).toBeInTheDocument();
  fireEvent.click(fix);
  await waitFor(() => expect(view.state.doc.toString()).toBe(`${source}\n-> DONE`));
});

it("withholds divert creation for inline choices and drops actions after an edit", async () => {
  const { problems, view } = await mountProjectWithCompiler({
    "story.ink": "-> opening\n=== opening ===\nThe door creaks. + [Go inside] -> inside\n-> absent",
  });

  expect(await problems.findByText("Choices must start on their own line.")).toBeInTheDocument();
  expect(problems.queryByRole("button", { name: "Create knot inside" })).toBeNull();
  await problems.findByRole("button", { name: "Create knot absent" });

  act(() => {
    view.dispatch({ changes: { from: 0, insert: "// edit\n" }, userEvent: "input.type" });
  });
  await waitFor(() => expect(problems.queryByRole("button", { name: "Create knot absent" })).toBeNull());
  expect(problems.getByText("Divert target not found: '-> absent'")).toBeInTheDocument();
});

it("keeps an unlocated INCLUDE error visible while editing the entry file’s first line", async () => {
  const { problems, view } = await mountProjectWithCompiler({
    "story.ink": "INCLUDE one.ink\nINCLUDE two.ink\n-> END",
    "one.ink": "INCLUDE opening.ink",
    "two.ink": "INCLUDE opening.ink",
  });

  const error = await problems.findByRole("button", { name: /Cannot locate opening.ink/ });
  expect(error).toBeDisabled();
  expect(error).not.toHaveTextContent("story.ink:1");
  expect(screen.queryByRole("button", { name: "Next error" })).toBeNull();

  act(() => {
    view.focus();
    view.dispatch({ changes: { from: 0, insert: " " }, userEvent: "input.type" });
  });
  expect(error).toBeVisible();
  expect(problems.queryByText("Editing…")).toBeNull();
});


it("applies a fix when Problems opens the phone editor for the first time", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 768px)",
    addEventListener() {},
    removeEventListener() {},
  }));
  const chapter = "=== opening ===\n-> strat\n\n=== start ===\n-> END";
  await renderProjectWithCompiler({
    "story.ink": "INCLUDE chapter.ink\n-> opening",
    "chapter.ink": chapter,
  });

  const problems = await screen.findByRole("button", { name: "Problems 1" });
  expect(screen.queryByRole("textbox", { name: /^Ink editor for/ })).toBeNull();
  fireEvent.click(problems);
  const drawer = await screen.findByRole("dialog", { name: "Problems" });
  fireEvent.click(within(drawer).getByRole("button", { name: "Change to start" }));

  // jsdom leaves the drawer's exit animation mounted, so the underlying
  // editor can still be aria-hidden even after the drawer has closed.
  expect(drawer).toHaveAttribute("data-state", "closed");
  const selector = '[role="textbox"][aria-label="Ink editor for chapter.ink"]';
  const input = await waitFor(() => {
    const editor = document.querySelector<HTMLElement>(selector);
    expect(editor).toBeInTheDocument();
    return editor!;
  });
  const view = EditorView.findFromDOM(input)!;
  await waitFor(() => expect(view.state.doc.toString()).toBe(chapter.replace("strat", "start")));
  act(() => { undo(view); });
  expect(view.state.doc.toString()).toBe(chapter);
  expect(view.state.selection.main.head).toBe(chapter.indexOf("strat"));
});
