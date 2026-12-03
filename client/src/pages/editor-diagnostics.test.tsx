import { EditorView } from "@codemirror/view";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Compiler } from "inkjs/full";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "@/App";
import { projectSaveSnapshot } from "@/lib/editor-project";
import { FileOperations } from "@/lib/file-operations";
import { compileInkScript } from "@/lib/ink-compiler";
import { createSingleFileProject } from "@/lib/ink-project";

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
