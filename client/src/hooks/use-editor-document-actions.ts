import { useCallback, useState } from "react";
import { createTutorialProject, createTutorialSettings, TUTORIAL_FILE_NAME } from "@/data/tutorial-story";
import { useFileImport, type ImportedFile } from "@/features/files/useFileImport";
import { toast } from "sonner";
import { FileOperations, type StoredInkDocument, type StoredStorySettings } from "@/lib/file-operations";
import { trackImportClicked, trackProjectCreated, trackProjectSavedLocal } from "@/lib/analytics";
import { readEditorProject, projectSaveSnapshot } from "@/lib/editor-project";
import { getDisplayTitleFromFilename, getFilename } from "@/lib/filename-utils";
import { createSingleFileProject, getProjectStorageName, parseInkProject, retargetProjectForCopy } from "@/lib/ink-project";
import type { InkProject } from "@/types/ink-project";

interface PendingDocumentAction {
  label: string;
  run: () => void;
}

interface UseEditorDocumentActionsOptions {
  project: InkProject;
  settings: StoredStorySettings;
  storageKey: string;
  getLiveProject: () => InkProject;
  openProject: (project: InkProject, settings: StoredStorySettings, storageKey: string | null) => void;
  saveCurrentDocument: () => Promise<boolean>;
  hasUnsavedChanges: () => boolean;
  recoveredAt: number | null;
  discardRecoveryDraft: () => void;
}

export function useEditorDocumentActions({
  project,
  settings,
  storageKey,
  getLiveProject,
  openProject,
  saveCurrentDocument,
  hasUnsavedChanges,
  recoveredAt,
  discardRecoveryDraft,
}: UseEditorDocumentActionsOptions) {
  const [pendingAction, setPendingAction] = useState<PendingDocumentAction | null>(null);
  const [isSavingBeforeAction, setIsSavingBeforeAction] = useState(false);
  const [isDuplicateProjectOpen, setIsDuplicateProjectOpen] = useState(false);
  const [isLocalSavesOpen, setIsLocalSavesOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const requestGuardedAction = useCallback((label: string, run: () => void) => {
    if (recoveredAt !== null || hasUnsavedChanges()) {
      setPendingAction({ label, run });
    } else {
      run();
    }
  }, [hasUnsavedChanges, recoveredAt]);

  const openStoredProject = useCallback((file: StoredInkDocument) => {
    const { project: loaded, settings: loadedSettings } = readEditorProject(file);
    openProject(loaded, loadedSettings, file.name);
  }, [openProject]);

  const handleLoad = useCallback(async ({ importedFilename, importedSource, kind }: ImportedFile) => {
    let importedProject: InkProject;
    let importedSettings: StoredStorySettings;
    if (kind === "archive") {
      if (!(importedSource instanceof ArrayBuffer)) {
        throw new Error("Could not read this project archive.");
      }

      const { parseInkPadBundle } = await import("@/lib/inkpad-bundle");
      try {
        const bundle = await parseInkPadBundle(importedSource);
        importedProject = bundle.project;
        importedSettings = bundle.settings ?? {};
      } catch (bundleError) {
        try {
          importedProject = parseInkProject(new TextDecoder().decode(importedSource));
          importedSettings = {};
        } catch {
          throw bundleError;
        }
      }

      const name = getProjectStorageName(importedProject);
      const availableName = FileOperations.getAvailableFileName(name);
      if (availableName !== name) {
        importedProject = retargetProjectForCopy(importedProject, importedProject.name, availableName);
      }
    } else {
      const fileName = FileOperations.getAvailableFileName(importedFilename);
      const source = typeof importedSource === "string" ? importedSource : new TextDecoder().decode(importedSource);
      importedProject = createSingleFileProject({
        name: getDisplayTitleFromFilename(importedFilename),
        fileName,
        content: source,
      });
      importedSettings = {};
    }

    const nextSettings: StoredStorySettings = {
      ...importedSettings,
      title: importedSettings.title ?? importedProject.name,
      previewMode: importedSettings.previewMode ?? "transcript",
    };
    const snapshot = projectSaveSnapshot(importedProject, nextSettings);
    openProject(importedProject, nextSettings, null);
    FileOperations.saveRecoveryDraft(snapshot.fileName, snapshot.content, snapshot.settings);
    trackProjectCreated("import");
  }, [openProject]);

  const createNewProject = useCallback(() => {
    const next = createSingleFileProject({
      name: "Untitled",
      fileName: FileOperations.getAvailableFileName("untitled.ink"),
      content: "",
    });
    openProject(next, { title: "Untitled", author: "", previewMode: "transcript" }, null);
    trackProjectCreated("blank");
  }, [openProject]);

  const handleNew = useCallback(() => {
    requestGuardedAction("create a new story", createNewProject);
  }, [createNewProject, requestGuardedAction]);

  const isTutorialOpen = storageKey === TUTORIAL_FILE_NAME;

  /** Whether the reader has a copy of the tutorial, open or saved. */
  const hasTutorial = useCallback(
    () => isTutorialOpen || FileOperations.fileExists(TUTORIAL_FILE_NAME),
    [isTutorialOpen],
  );

  const handleOpenTutorial = useCallback(() => {
    if (isTutorialOpen) return;
    requestGuardedAction("open the tutorial", () => {
      const saved = FileOperations.loadFile(TUTORIAL_FILE_NAME);
      if (saved) {
        openStoredProject(saved);
      } else {
        openProject(createTutorialProject(), createTutorialSettings(), null);
      }
    });
  }, [isTutorialOpen, openProject, openStoredProject, requestGuardedAction]);

  /** Replaces the reader's copy of the tutorial with the original and opens it. */
  const handleResetTutorial = useCallback(() => {
    const reset = () => openProject(createTutorialProject(), createTutorialSettings(), TUTORIAL_FILE_NAME);
    // Edits to the open tutorial are what the reader just chose to discard,
    // so only guard unsaved work in some other project.
    if (isTutorialOpen) {
      discardRecoveryDraft();
      reset();
    } else {
      requestGuardedAction("reset the tutorial", reset);
    }
  }, [discardRecoveryDraft, isTutorialOpen, openProject, requestGuardedAction]);

  const importFromDisk = useFileImport({
    onLoad: handleLoad,
    onError: (message) => toast.error("Import failed", { description: message }),
  });

  const handleOpenFromDisk = useCallback(() => {
    trackImportClicked("file_picker");
    requestGuardedAction("open another file", importFromDisk);
  }, [importFromDisk, requestGuardedAction]);

  const handleOpenRecent = useCallback((fileName: string) => {
    requestGuardedAction(`open ${fileName}`, () => {
      const file = FileOperations.loadFile(fileName);
      if (!file) {
        toast.error("Could not open file", { description: `${fileName} is no longer available in local storage.` });
        return;
      }
      openStoredProject(file);
    });
  }, [openStoredProject, requestGuardedAction]);

  const handleOpenManagedFile = useCallback((fileName: string) => {
    setIsLocalSavesOpen(false);
    handleOpenRecent(fileName);
  }, [handleOpenRecent]);

  const handleSaveAndContinue = useCallback(async () => {
    if (!pendingAction) return;
    setIsSavingBeforeAction(true);
    try {
      if (await saveCurrentDocument()) {
        setPendingAction(null);
        pendingAction.run();
      }
    } finally {
      setIsSavingBeforeAction(false);
    }
  }, [pendingAction, saveCurrentDocument]);

  const handleDiscardAndContinue = useCallback(() => {
    if (!pendingAction) return;
    discardRecoveryDraft();
    setPendingAction(null);
    pendingAction.run();
  }, [discardRecoveryDraft, pendingAction]);

  const duplicateProjectExtension: ".inkpad" | ".ink" = Object.keys(project.files).length > 1 ? ".inkpad" : ".ink";
  const handleDuplicateProject = useCallback(() => setIsDuplicateProjectOpen(true), []);

  const handleConfirmDuplicateProject = useCallback(async (name: string) => {
    const projectName = name.trim();
    if (!projectName) return;
    const requestedFilename = getFilename(projectName.replace(/\.(?:inkpad|ink)$/i, ""), duplicateProjectExtension);
    try {
      const nextFilename = FileOperations.getAvailableFileName(requestedFilename);
      const copy = retargetProjectForCopy(getLiveProject(), projectName, nextFilename);
      const { content } = projectSaveSnapshot(copy, settings);
      await FileOperations.saveFile(nextFilename, content, settings);
      openProject(copy, settings, nextFilename);
      trackProjectSavedLocal({ storage: "local_storage", storyText: content });
      toast.success("Project duplicated", { description: "Saved in this browser." });
      setIsDuplicateProjectOpen(false);
    } catch (error) {
      toast.error("Could not duplicate project", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }, [duplicateProjectExtension, getLiveProject, openProject, settings]);

  const handleDuplicateLocalFile = useCallback(async (fileName: string) => {
    try {
      const duplicate = await FileOperations.duplicateFile(fileName);
      if (!duplicate) throw new Error(`${fileName} could not be duplicated.`);
    } catch (error) {
      toast.error("Duplicate failed", { description: error instanceof Error ? error.message : "Unknown error" });
    }
  }, []);

  const handleDeleteLocalFiles = useCallback((fileNames: string[]) => {
    const uniqueFileNames = Array.from(new Set(fileNames));
    const missingFiles = uniqueFileNames.filter((fileName) => !FileOperations.deleteFile(fileName));
    setDeleteTarget(null);

    if (missingFiles.length > 0) {
      toast.error("Delete failed", {
        description: `${missingFiles.join(", ")} ${missingFiles.length === 1 ? "is" : "are"} no longer available.`,
      });
    }

    if (uniqueFileNames.includes(storageKey)) {
      const nextFile = FileOperations.getAllFiles()[0];
      if (nextFile) {
        openStoredProject(nextFile);
      } else {
        createNewProject();
      }
    }
  }, [createNewProject, openStoredProject, storageKey]);

  const handleConfirmDeleteLocalFile = useCallback(() => {
    if (deleteTarget) handleDeleteLocalFiles([deleteTarget]);
  }, [deleteTarget, handleDeleteLocalFiles]);

  return {
    pendingAction,
    setPendingAction,
    isSavingBeforeAction,
    isDuplicateProjectOpen,
    setIsDuplicateProjectOpen,
    isLocalSavesOpen,
    setIsLocalSavesOpen,
    deleteTarget,
    setDeleteTarget,
    handleNew,
    isTutorialOpen,
    hasTutorial,
    handleOpenTutorial,
    handleResetTutorial,
    handleOpenFromDisk,
    handleOpenRecent,
    handleOpenManagedFile,
    handleSaveAndContinue,
    handleDiscardAndContinue,
    handleDuplicateProject,
    duplicateProjectExtension,
    handleConfirmDuplicateProject,
    handleDuplicateLocalFile,
    handleDeleteLocalFiles,
    handleConfirmDeleteLocalFile,
  };
}
