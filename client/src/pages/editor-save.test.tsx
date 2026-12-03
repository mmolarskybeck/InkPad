import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import App from "@/App";
import { setAnalyticsEnabled } from "@/lib/analytics";
import { FileOperations } from "@/lib/file-operations";
import { projectSaveSnapshot } from "@/lib/editor-project";
import { createSingleFileProject, parseInkProject } from "@/lib/ink-project";
import { LocalStorageBackend } from "@/lib/project-store/localstorage-backend";

vi.mock("@/components/editor/codemirror-editor", async () => {
  const { forwardRef, useImperativeHandle, useRef } = await import("react");
  return {
    CodeMirrorEditor: forwardRef(function TestEditor(
      { value, onChange }: { value: string; onChange: (value: string) => void },
      ref,
    ) {
      const input = useRef<HTMLTextAreaElement>(null);
      useImperativeHandle(ref, () => ({
        getValue: () => input.current?.value ?? value,
        flushChanges: () => {},
        layout: () => {},
        focus: () => input.current?.focus(),
      }), [value]);
      return <textarea ref={input} aria-label="Ink source" value={value} onChange={(event) => onChange(event.target.value)} />;
    }),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  FileOperations.resetForTests();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

it("keeps the newest recovery draft until both toolbar saves have finished", async () => {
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
    content: "Original",
  });
  const { fileName, content, settings } = projectSaveSnapshot(project, {
    title: "Story",
    previewMode: "transcript",
  });
  await FileOperations.saveFile(fileName, content, settings);

  const releases: Array<() => void> = [];
  const putFile = LocalStorageBackend.prototype.putFile;
  vi.spyOn(LocalStorageBackend.prototype, "putFile").mockImplementation(async function (this: LocalStorageBackend, doc) {
    await new Promise<void>((resolve) => releases.push(resolve));
    await putFile.call(this, doc);
  });

  const user = userEvent.setup();
  setAnalyticsEnabled(false);
  render(<App />);
  const editor = await screen.findByRole("textbox", { name: "Ink source" });
  const save = async () => {
    fireEvent.keyDown(screen.getByRole("button", { name: "Save" }), { key: "Enter" });
    await user.click(await screen.findByRole("menuitem", { name: /^Save/ }));
  };

  fireEvent.change(editor, { target: { value: "First edit" } });
  await save();
  await waitFor(() => expect(releases).toHaveLength(1));
  fireEvent.change(editor, { target: { value: "Latest edit" } });
  await save();
  fireEvent(window, new Event("pagehide"));

  await act(async () => releases[0]());
  await waitFor(() => expect(releases).toHaveLength(2));
  expect(FileOperations.loadRecoveryDraft()?.content).toContain("Latest edit");
  expect(screen.getByTestId("save-status-trigger")).toHaveAccessibleName(/Saving changes/);

  await act(async () => releases[1]());
  await waitFor(() => expect(screen.getByTestId("save-status-trigger")).toHaveAccessibleName(/Autosaved/));
  const [persisted] = await new LocalStorageBackend().loadAllFiles();
  expect(parseInkProject(persisted.content).files["story.ink"].content).toBe("Latest edit");
  expect(FileOperations.loadRecoveryDraft()).toBeNull();
});
