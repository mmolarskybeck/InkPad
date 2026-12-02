import { act, renderHook } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useEditorDocumentActions } from "./use-editor-document-actions";
import { FileOperations } from "@/lib/file-operations";
import { createSingleFileProject, parseInkProject } from "@/lib/ink-project";
import type { AutosaveStatus } from "@/hooks/use-autosave";
import type { InkDocument } from "@/types/ink-document";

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

const autosave = {
  saveState: "saved",
  lastSavedAt: null,
  isLeader: true,
  saveNow: vi.fn(),
  markSaved: vi.fn(),
} satisfies AutosaveStatus;

const currentDocument = {
  id: "document-1",
  filename: "story.ink",
  title: "Story",
  source: "Story text",
  author: "",
  previewMode: "transcript",
  updatedAt: 1,
} satisfies InkDocument;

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

  it("opens stored InkPad project saves through the project loader instead of as raw JSON", async () => {
    const project = createSingleFileProject({
      id: "project-1",
      name: "Novel",
      fileName: "chapter1.ink",
      content: "Chapter one",
    });
    project.files["chapter2.ink"] = { content: "Chapter two" };
    await FileOperations.saveFile("Novel.inkpad", JSON.stringify(project), { title: "Novel" });

    const setCurrentDocument = vi.fn();
    const applyLoadedProjectFile = vi.fn(() => true);
    const { result } = renderHook(() => useEditorDocumentActions({
      currentDocument,
      setCurrentDocument,
      setRecentFiles: vi.fn(),
      applyLoadedProjectFile,
      recoveredAt: null,
      setRecoveredAt: vi.fn(),
      setIsRecoveryBannerDismissed: vi.fn(),
      autosave,
      getCurrentSource: vi.fn(() => currentDocument.source),
      cancelPendingRecoveryDraft: vi.fn(),
      resetBufferedSource: vi.fn(),
      compileLive: vi.fn(),
      stopStory: vi.fn(),
    }));

    act(() => {
      result.current.handleOpenRecent("Novel.inkpad");
    });

    expect(applyLoadedProjectFile).toHaveBeenCalledWith(expect.objectContaining({
      name: "Novel.inkpad",
      content: JSON.stringify(project),
    }));
    expect(setCurrentDocument).not.toHaveBeenCalled();
  });

  it("renames multi-file local project saves as .inkpad containers", async () => {
    const project = createSingleFileProject({
      id: "project-1",
      name: "Novel",
      fileName: "chapter1.ink",
      content: "Chapter one",
    });
    project.files["chapter2.ink"] = { content: "Chapter two" };
    const serializedProject = JSON.stringify(project);
    await FileOperations.saveFile("Novel.inkpad", serializedProject, { title: "Novel" });

    const { result } = renderHook(() => useEditorDocumentActions({
      currentDocument,
      setCurrentDocument: vi.fn(),
      setRecentFiles: vi.fn(),
      recoveredAt: null,
      setRecoveredAt: vi.fn(),
      setIsRecoveryBannerDismissed: vi.fn(),
      autosave,
      getCurrentSource: vi.fn(() => currentDocument.source),
      cancelPendingRecoveryDraft: vi.fn(),
      resetBufferedSource: vi.fn(),
      compileLive: vi.fn(),
      stopStory: vi.fn(),
    }));

    await act(async () => {
      result.current.openFileActionDialog("rename", "Novel.inkpad");
    });

    expect(result.current.getFileActionExtension()).toBe(".inkpad");

    await act(async () => {
      await result.current.handleConfirmFileAction("Better Novel");
    });

    await FileOperations.flush();

    expect(FileOperations.loadFile("Novel.inkpad")).toBeNull();
    expect(FileOperations.loadFile("Better Novel.ink")).toBeNull();
    expect(FileOperations.loadFile("Better Novel.inkpad")?.content).toBe(serializedProject);
  });

  it("rolls back a partial rename so the same name can be retried", async () => {
    await FileOperations.saveFile("story.ink", currentDocument.source);
    const deleteSpy = vi.spyOn(FileOperations, "deleteFileDurably").mockResolvedValueOnce(false);

    const { result } = renderHook(() => useEditorDocumentActions({
      currentDocument,
      setCurrentDocument: vi.fn(),
      setRecentFiles: vi.fn(),
      recoveredAt: null,
      setRecoveredAt: vi.fn(),
      setIsRecoveryBannerDismissed: vi.fn(),
      autosave,
      getCurrentSource: vi.fn(() => currentDocument.source),
      cancelPendingRecoveryDraft: vi.fn(),
      resetBufferedSource: vi.fn(),
      compileLive: vi.fn(),
      stopStory: vi.fn(),
    }));

    act(() => result.current.openFileActionDialog("rename", "story.ink"));
    await act(async () => {
      await result.current.handleConfirmFileAction("Renamed");
    });

    expect(FileOperations.loadFile("story.ink")?.content).toBe(currentDocument.source);
    expect(FileOperations.loadFile("Renamed.ink")).toBeNull();
    expect(FileOperations.getActiveFileName()).toBe("story.ink");

    await act(async () => {
      await result.current.handleConfirmFileAction("Renamed");
    });

    expect(FileOperations.loadFile("story.ink")).toBeNull();
    expect(FileOperations.loadFile("Renamed.ink")?.content).toBe(currentDocument.source);
    expect(FileOperations.loadFile("Renamed-2.ink")).toBeNull();
    expect(FileOperations.getActiveFileName()).toBe("Renamed.ink");
    deleteSpy.mockRestore();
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
    await FileOperations.saveFile(sourceFilename, serializedProject, { title: "Story" });
    await FileOperations.saveFile(`Novel-Copy${extension}`, "An existing project");
    const setCurrentDocument = vi.fn();
    const applyLoadedProjectFile = vi.fn(() => true);
    const { result } = renderHook(() => useEditorDocumentActions({
      currentDocument,
      setCurrentDocument,
      setRecentFiles: vi.fn(),
      applyLoadedProjectFile,
      currentSaveFileName: sourceFilename,
      getCurrentSaveFile: vi.fn(() => ({
        filename: sourceFilename,
        content: serializedProject,
      })),
      recoveredAt: null,
      setRecoveredAt: vi.fn(),
      setIsRecoveryBannerDismissed: vi.fn(),
      autosave,
      getCurrentSource: vi.fn(() => currentDocument.source),
      cancelPendingRecoveryDraft: vi.fn(),
      resetBufferedSource: vi.fn(),
      compileLive: vi.fn(),
      stopStory: vi.fn(),
    }));

    await act(async () => {
      result.current.openFileActionDialog("duplicate-project");
    });

    expect(result.current.getFileActionExtension()).toBe(extension);
    expect(result.current.getFileActionInitialName()).toBe("Novel (copy)");

    await act(async () => {
      await result.current.handleConfirmFileAction("  Novel/Copy  ");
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
    expect(applyLoadedProjectFile).toHaveBeenCalledWith(expect.objectContaining({
      name: copiedFilename,
    }));
    expect(setCurrentDocument).not.toHaveBeenCalled();
  });
});
