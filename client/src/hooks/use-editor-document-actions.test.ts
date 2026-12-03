import { act, renderHook } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useEditorDocumentActions } from "./use-editor-document-actions";
import { FileOperations, type StoredStorySettings } from "@/lib/file-operations";
import { createSingleFileProject, parseInkProject } from "@/lib/ink-project";
import type { InkProject } from "@/types/ink-project";
import { TUTORIAL_FILE_NAME, TUTORIAL_NAME, TUTORIAL_STORY } from "@/data/tutorial-story";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();

  get length() {
    return this.values.size;
  }

  clear() {
    this.values.clear();
  }

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  key(index: number) {
    return Array.from(this.values.keys())[index] ?? null;
  }

  removeItem(key: string) {
    this.values.delete(key);
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

const currentProject = createSingleFileProject({
  id: "document-1",
  name: "Story",
  fileName: "story.ink",
  content: "Story text",
});

function createOptions(
  project: InkProject = currentProject,
  settings: StoredStorySettings = {},
  storageKey = "story.ink",
) {
  return {
    project,
    settings,
    storageKey,
    getLiveProject: vi.fn(() => project),
    openProject: vi.fn(),
    saveCurrentDocument: vi.fn().mockResolvedValue(true),
    hasUnsavedChanges: vi.fn(() => false),
    recoveredAt: null,
    discardRecoveryDraft: vi.fn(),
  };
}

describe("useEditorDocumentActions", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: new MemoryStorage(),
    });
  });

  beforeEach(async () => {
    localStorage.clear();
    FileOperations.resetForTests();
    await FileOperations.init();
    vi.clearAllMocks();
  });

  describe("tutorial", () => {
    const tutorialProject = expect.objectContaining({
      name: TUTORIAL_NAME,
      entryFile: TUTORIAL_FILE_NAME,
      files: { [TUTORIAL_FILE_NAME]: expect.objectContaining({ content: TUTORIAL_STORY }) },
    });

    it("saves unsaved work first, then opens a new copy when there is none", async () => {
      const options = createOptions();
      options.hasUnsavedChanges.mockReturnValue(true);
      const { result } = renderHook(() => useEditorDocumentActions(options));

      expect(result.current.hasTutorial()).toBe(false);
      act(() => result.current.handleOpenTutorial());
      expect(result.current.pendingAction?.label).toBe("open the tutorial");
      expect(options.openProject).not.toHaveBeenCalled();

      await act(() => result.current.handleSaveAndContinue());
      expect(options.openProject).toHaveBeenCalledWith(
        tutorialProject,
        expect.objectContaining({ title: TUTORIAL_NAME, previewMode: "transcript" }),
        null,
      );
    });

    it("reopens the reader's saved copy instead of making another", async () => {
      await FileOperations.saveFile(TUTORIAL_FILE_NAME, "VAR has_key = true\nMy edits.");
      const options = createOptions();
      const { result } = renderHook(() => useEditorDocumentActions(options));

      expect(result.current.hasTutorial()).toBe(true);
      act(() => result.current.handleOpenTutorial());

      const [opened, , storageKey] = options.openProject.mock.calls[0];
      expect(storageKey).toBe(TUTORIAL_FILE_NAME);
      expect(opened.files[opened.entryFile].content).toBe("VAR has_key = true\nMy edits.");
      expect(FileOperations.fileExists("the-last-train-2.ink")).toBe(false);
    });

    it("does nothing when the tutorial is already open", () => {
      const options = createOptions(currentProject, {}, TUTORIAL_FILE_NAME);
      const { result } = renderHook(() => useEditorDocumentActions(options));

      expect(result.current.isTutorialOpen).toBe(true);
      act(() => result.current.handleOpenTutorial());
      expect(options.openProject).not.toHaveBeenCalled();
      expect(result.current.pendingAction).toBeNull();
    });

    it("resets the open tutorial without asking to save the edits being discarded", () => {
      const options = createOptions(currentProject, {}, TUTORIAL_FILE_NAME);
      options.hasUnsavedChanges.mockReturnValue(true);
      const { result } = renderHook(() => useEditorDocumentActions(options));

      act(() => result.current.handleResetTutorial());
      expect(result.current.pendingAction).toBeNull();
      expect(options.discardRecoveryDraft).toHaveBeenCalled();
      expect(options.openProject).toHaveBeenCalledWith(tutorialProject, expect.anything(), TUTORIAL_FILE_NAME);
    });

    it("guards unsaved work in another project before resetting the tutorial", async () => {
      await FileOperations.saveFile(TUTORIAL_FILE_NAME, "My edits.");
      const options = createOptions();
      options.hasUnsavedChanges.mockReturnValue(true);
      const { result } = renderHook(() => useEditorDocumentActions(options));

      act(() => result.current.handleResetTutorial());
      expect(result.current.pendingAction?.label).toBe("reset the tutorial");
      await act(() => result.current.handleSaveAndContinue());
      expect(options.openProject).toHaveBeenCalledWith(tutorialProject, expect.anything(), TUTORIAL_FILE_NAME);
    });
  });

  it("opens stored InkPad project saves through the project loader instead of as raw JSON", async () => {
    const project = createSingleFileProject({
      id: "project-1",
      name: "Novel",
      fileName: "chapter1.ink",
      content: "Chapter one",
    });
    project.files["chapter2.ink"] = { content: "Chapter two" };
    await FileOperations.saveFile("Novel.inkpad", JSON.stringify(project), { title: "Novel" });

    const options = createOptions();
    const { result } = renderHook(() => useEditorDocumentActions(options));

    act(() => {
      result.current.handleOpenRecent("Novel.inkpad");
    });

    expect(options.openProject).toHaveBeenCalledWith(
      project,
      expect.objectContaining({ title: "Novel" }),
      "Novel.inkpad",
    );
  });

  it("opens a raw Ink save as a single-file project with its original name and metadata", async () => {
    const source = "Once upon a time";
    const settings = { title: "A Story", author: "An Author", previewMode: "transcript" } satisfies StoredStorySettings;
    await FileOperations.saveFile("original.ink", source, settings);
    const options = createOptions();
    const { result } = renderHook(() => useEditorDocumentActions(options));

    act(() => {
      result.current.handleOpenRecent("original.ink");
    });

    expect(options.openProject).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "A Story",
        entryFile: "original.ink",
        files: { "original.ink": { content: source } },
      }),
      expect.objectContaining(settings),
      "original.ink",
    );
  });

  it("waits for a successful save before opening another project with unsaved changes", async () => {
    const project = createSingleFileProject({
      id: "project-2",
      name: "Another Story",
      fileName: "another.ink",
      content: "Another story text",
    });
    await FileOperations.saveFile("another.ink", JSON.stringify(project));
    const options = createOptions();
    options.hasUnsavedChanges.mockReturnValue(true);
    options.saveCurrentDocument.mockResolvedValueOnce(false);
    const { result } = renderHook(() => useEditorDocumentActions(options));

    act(() => result.current.handleOpenRecent("another.ink"));

    expect(options.openProject).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.handleSaveAndContinue();
    });

    expect(options.saveCurrentDocument).toHaveBeenCalledTimes(1);
    expect(options.openProject).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.handleSaveAndContinue();
    });

    expect(options.saveCurrentDocument).toHaveBeenCalledTimes(2);
    expect(options.openProject).toHaveBeenCalledExactlyOnceWith(
      project,
      expect.objectContaining({ title: "Another Story" }),
      "another.ink",
    );
  });

  it.each([".ink", ".inkpad"] as const)("duplicates a project using %s browser storage", async (extension) => {
    const hasMultipleFiles = extension === ".inkpad";
    const project = createSingleFileProject({
      id: "project-1",
      name: "Novel",
      fileName: "chapter1.ink",
      content: hasMultipleFiles ? "# title: Story\nINCLUDE chapters/chapter2.ink\nChapter one" : "# title: Story\nChapter one",
    });
    if (hasMultipleFiles) {
      project.files["chapters/chapter2.ink"] = { content: "Chapter two" };
    }
    const sourceFilename = hasMultipleFiles ? "Novel.inkpad" : "chapter1.ink";
    const serializedProject = JSON.stringify(project);
    const settings = { title: "Story" };
    await FileOperations.saveFile(sourceFilename, serializedProject, settings);
    await FileOperations.saveFile(`Novel-Copy${extension}`, "An existing project");
    const options = createOptions(project, settings, sourceFilename);
    const { result } = renderHook(() => useEditorDocumentActions(options));

    act(() => result.current.handleDuplicateProject());

    expect(result.current.isDuplicateProjectOpen).toBe(true);
    expect(result.current.duplicateProjectExtension).toBe(extension);

    await act(async () => {
      await result.current.handleConfirmDuplicateProject("  Novel/Copy  ");
    });

    const copiedFilename = `Novel-Copy-2${extension}`;
    const savedCopy = FileOperations.loadFile(copiedFilename);
    expect(savedCopy).not.toBeNull();
    const copiedProject = parseInkProject(savedCopy!.content);
    expect(copiedProject.id).not.toBe(project.id);
    expect(copiedProject.name).toBe("Novel/Copy");
    expect(copiedProject.nameIsExplicit).toBe(true);
    expect(savedCopy?.settings?.title).toBe("Story");
    if (hasMultipleFiles) {
      expect(copiedProject.exportNameBase).toBe("Novel-Copy-2");
      expect(copiedProject.exportNameIsExplicit).toBe(true);
      expect(copiedProject.entryFile).toBe(project.entryFile);
      expect(copiedProject.files).toEqual(project.files);
    } else {
      expect(copiedProject.entryFile).toBe(copiedFilename);
      expect(copiedProject.files).toEqual({ [copiedFilename]: project.files[project.entryFile] });
    }
    expect(FileOperations.loadFile(sourceFilename)?.content).toBe(serializedProject);
    expect(FileOperations.loadFile(`Novel-Copy${extension}`)?.content).toBe("An existing project");
    expect(options.openProject).toHaveBeenCalledExactlyOnceWith(copiedProject, savedCopy?.settings, copiedFilename);
  });
});
