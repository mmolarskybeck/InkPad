import { lazy, Suspense, useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { Ref } from "react";
import { TopMenu } from "@/components/editor/top-menu";
import type {
  CodeMirrorEditorHandle,
  CodeMirrorEditorControlState,
  CodeMirrorEditorInsertOptions,
  CodeMirrorEditorProps,
  EditorQuickFixRequest,
} from "@/components/editor/codemirror-editor";
import { StoryPreview } from "@/components/editor/story-preview";
import { ErrorPanel } from "@/components/editor/error-panel";
import { VariableInspector } from "@/components/editor/variable-inspector";
import {
  ProjectFilesPane,
  PROJECT_FILES_DEFAULT_WIDTH,
} from "@/components/editor/project-files-pane";
import {
  EditorWorkspace,
  type DesktopBottomPanelHandle,
  type DockSidePanelTab,
  type FocusedPanel,
  type MobileDrawer,
  type MobileTab,
} from "@/components/editor/editor-workspace";
import { InsertPalette } from "@/components/editor/insert-palette";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useInkStory } from "@/hooks/use-ink-story";
import { sameSaveSnapshot, useAutosave, type SaveSnapshot } from "@/hooks/use-autosave";
import { describeSaveError, shouldOpenFirstEditSaveDetails } from "@/lib/save-feedback";
import { useEditorSourceBuffer } from "@/hooks/use-editor-source-buffer";
import { useEditorDocumentActions } from "@/hooks/use-editor-document-actions";
import { useSaveErrorToast } from "@/hooks/use-save-error-toast";
import { toast } from "sonner";
import { lazyDialog } from "@/components/editor/dialog-load-error";
import { UsageStatsNotice } from "@/components/editor/usage-stats-notice";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMobileKeyboardViewport } from "@/hooks/use-mobile-keyboard-viewport";
import { usePreferences } from "@/components/preferences-provider";
import { useSnippetLibrary } from "@/features/snippets/snippet-library-provider";
import type { InkSnippet } from "@/features/snippets/ink-snippets";
import type {
  CustomSnippet,
  CustomSnippetInput,
} from "@/features/snippets/custom-snippets";
import { createTutorialProject, createTutorialSettings } from "@/data/tutorial-story";
import { isApplePlatform } from "@/lib/keyboard-shortcuts";
import { FileOperations, type RecoveryDraft, type StoredInkDocument, type StoredStorySettings } from "@/lib/file-operations";
import { projectSaveSnapshot, readEditorProject } from "@/lib/editor-project";
import { getDisplayTitleFromFilename, getFilename, replaceFilenameExtension } from "@/lib/filename-utils";
import { cn } from "@/lib/utils";
import { useStoryExport } from "@/features/export/useStoryExport";
import { AlertTriangle, ChevronDown, ChevronUp, Copy, File, FilePlus2, FileText, Lock, Trash2, X } from "lucide-react";
import type { InkCompilerError } from "@/lib/ink-compiler";
import type { InkProject } from "@/types/ink-project";
import {
  resolveMetadata,
} from "@/lib/tag-interpreter";
import type { MetadataField, ThemeName } from "@/lib/tag-interpreter";
import {
  DEFAULT_HTML_EXPORT_APPEARANCE,
  type HtmlExportFont,
  type HtmlExportRequest,
  type HtmlExportTheme,
} from "@/features/export/html-export-options";
import { findTopLevelTagLine, parseTagsFromSource, setTopLevelTag, removeTopLevelTag } from "@/lib/ink-source-tags";
import {
  trackErrorPanelOpened,
  trackMobileTabChanged,
  trackNavigatorUsed,
  trackPanelLayoutChanged,
  trackSnippetInserted,
  trackStoryRun,
  useAnalyticsPreference,
  type AnalyticsMobileTab,
  type PanelLayout,
  type SnippetType,
} from "@/lib/analytics";
import { buildSymbolTable } from "@/inkLanguage/buildSymbolTable";
import type { InkSymbol } from "@/inkLanguage/inkSymbols";
import {
  adaptCompilerDiagnostic,
  LOOSE_END_CODE,
  UNRESOLVED_DIVERT_CODE,
} from "@/inkLanguage/diagnosticAdapter";
import { getAddLooseEndDivertEdit, getUnresolvedDivertFixes, type InkQuickFix } from "@/inkLanguage/quickFixes";
import { getMissingStartDiagnostic } from "@/inkLanguage/inkDiagnostics";
import type { EditorDiagnostic } from "@/types/editor-diagnostic";
import { getEditorDiagnosticLine } from "@/types/editor-diagnostic";
import {
  createSingleFileProject,
  deleteProjectFile,
  duplicateProjectFile,
  getProjectStorageName,
  tryParseInkProject,
  pinProjectName,
  projectToCompileInput,
  reconcileProjectNaming,
  renameProjectFile,
} from "@/lib/ink-project";
import { normalizeInkProjectFilePath } from "@/lib/ink-project-paths";
import type { SettingsTab } from "@/components/editor/settings-sheet";
import { LegacyDomainBanner } from "@/components/editor/legacy-domain-banner";
import {
  isLegacyShadowboxHost,
  shouldAutoShowMigrationNotice,
  snoozeMigrationNotice,
  suppressMigrationNotice,
} from "@/lib/domain-migration";

const LazyCodeMirrorEditor = lazy(() =>
  loadCodeMirrorEditor().then((module) => ({
    default: module.CodeMirrorEditor,
  })),
);

const LazyCustomSnippetDialog = lazyDialog(
  async () => (await import("@/components/editor/custom-snippet-dialog")).CustomSnippetDialog,
  "Could not open the snippet editor",
);

const LazySettingsSheet = lazy(() =>
  import("@/components/editor/settings-sheet").then((module) => ({
    default: module.SettingsSheet,
  })),
);

const LazyFileActionDialog = lazy(() =>
  import("@/components/editor/file-action-dialog").then((module) => ({
    default: module.FileActionDialog,
  })),
);

const LazyLocalSavesDialog = lazy(() =>
  import("@/components/editor/local-saves-dialog").then((module) => ({
    default: module.LocalSavesDialog,
  })),
);

const LazyDomainMigrationDialog = lazy(() =>
  import("@/components/editor/domain-migration-dialog").then((module) => ({
    default: module.DomainMigrationDialog,
  })),
);

const IS_LEGACY_SHADOWBOX_HOST = isLegacyShadowboxHost();

function shouldShowDomainMigrationDialog(): boolean {
  return IS_LEGACY_SHADOWBOX_HOST && shouldAutoShowMigrationNotice();
}

const PHONE_MEDIA_QUERY = "(max-width: 768px)";

// Snippet ids that map onto an existing analytics bucket; anything else
// (including every user-authored snippet) reports as "custom".
const ANALYTICS_SNIPPET_TYPES = new Set<string>([
  "knot",
  "stitch",
  "choice",
  "conditional",
  "variable",
  "list",
  "function",
  "divert",
]);

type CustomSnippetDialogState =
  | { open: false }
  | { open: true; mode: "create" }
  | { open: true; mode: "edit"; snippet: CustomSnippet };

function isPhoneViewport() {
  if (typeof window === "undefined") {
    return false;
  }

  return window.matchMedia(PHONE_MEDIA_QUERY).matches;
}

function loadCodeMirrorEditor() {
  return import("@/components/editor/codemirror-editor");
}

function prefetchCodeMirrorEditor() {
  void loadCodeMirrorEditor().catch(() => {
    // A failed prefetch should not block opening the editor tab later.
  });
}

function getSingleTextChange(current: string, next: string) {
  let from = 0;
  const shortestLength = Math.min(current.length, next.length);
  while (from < shortestLength && current[from] === next[from]) {
    from += 1;
  }

  let currentEnd = current.length;
  let nextEnd = next.length;
  while (
    currentEnd > from
    && nextEnd > from
    && current[currentEnd - 1] === next[nextEnd - 1]
  ) {
    currentEnd -= 1;
    nextEnd -= 1;
  }

  return {
    from,
    to: currentEnd,
    insert: next.slice(from, nextEnd),
  };
}

interface StartupState {
  project: InkProject;
  settings: StoredStorySettings;
  storageKey: string | null;
  recoveredAt: number | null;
  initialSavedSnapshot?: SaveSnapshot;
}

function getProjectFileSource(project: InkProject, fileId: string): string {
  return project.files[fileId]?.content ?? "";
}

function withProjectFileSource(project: InkProject, fileId: string, source: string): InkProject {
  if (project.files[fileId]?.content === source) return project;
  return {
    ...project,
    files: {
      ...project.files,
      [fileId]: { content: source },
    },
  };
}

async function createProjectBundleBlob(project: InkProject, settings: StoredStorySettings) {
  const { createInkPadBundleBlob } = await import("@/lib/inkpad-bundle");
  return createInkPadBundleBlob(project, settings);
}

function getProjectExportName(project: InkProject): string {
  const baseName = (project.exportNameBase || project.name || project.entryFile.replace(/\.ink$/i, "")).trim();
  return getFilename(baseName.replace(/\.inkpad$/i, ""), ".inkpad");
}

function getSortedProjectFileIds(project: InkProject): string[] {
  return Object.keys(project.files).sort((a, b) => {
    if (a === project.entryFile) return -1;
    if (b === project.entryFile) return 1;
    return a.localeCompare(b);
  });
}

function EditorPaneSkeleton({
  fileName,
  showHeader,
  compact = false,
}: {
  fileName: string;
  showHeader: boolean;
  compact?: boolean;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-editor-bg">
      {showHeader && (
        <div className="flex h-11 shrink-0 items-center border-b border-border-color bg-panel-bg px-3 lg:px-4">
          <div className="h-3.5 w-28 max-w-[45vw] rounded-sm bg-border-color/70" aria-hidden="true" />
          <span className="sr-only">Loading editor for {fileName}</span>
        </div>
      )}
      <div className="grid min-h-0 flex-1 place-items-center p-4" aria-hidden="true">
        {compact ? (
          <div className="flex items-center gap-3 font-mono text-[0.8125rem] uppercase tracking-[0.14em] text-text-secondary">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-border-color border-t-accent-blue" />
            Loading editor
          </div>
        ) : (
          <div className="w-full space-y-3 opacity-70">
            <div className="h-3 w-3/4 rounded-sm bg-border-color/60" />
            <div className="h-3 w-1/2 rounded-sm bg-border-color/45" />
            <div className="h-3 w-2/3 rounded-sm bg-border-color/45" />
            <div className="h-3 w-5/12 rounded-sm bg-border-color/35" />
          </div>
        )}
      </div>
    </div>
  );
}

function CodeEditorPane(props: CodeMirrorEditorProps & {
  editorRef: Ref<CodeMirrorEditorHandle>;
  isPhone: boolean;
  isVisible: boolean;
}) {
  const {
    editorRef,
    fileName,
    isPhone,
    isVisible,
    showHeader = true,
    ...editorProps
  } = props;
  const [shouldMountEditor, setShouldMountEditor] = useState(() => !isPhone || isVisible);

  useEffect(() => {
    if (!shouldMountEditor && (!isPhone || isVisible)) {
      setShouldMountEditor(true);
    }
  }, [isPhone, isVisible, shouldMountEditor]);

  if (!shouldMountEditor) {
    return null;
  }

  return (
    <Suspense
      fallback={(
        <EditorPaneSkeleton
          fileName={fileName}
          showHeader={showHeader}
          compact={isPhone}
        />
      )}
    >
      <LazyCodeMirrorEditor
        ref={editorRef}
        {...editorProps}
        fileName={fileName}
        showHeader={showHeader}
      />
    </Suspense>
  );
}

function getStartupState(): StartupState {
  try {
    const file = FileOperations.loadStartupFile();
    if (file) {
      const { project, settings } = readEditorProject(file);
      const recovered = !("lastSavedAt" in file);
      const snapshot = projectSaveSnapshot(project, settings);
      return {
        project,
        settings,
        storageKey: recovered ? (file as RecoveryDraft).previousStorageKey
          ?? (FileOperations.fileExists(file.name) ? file.name : null) : file.name,
        recoveredAt: recovered ? file.lastModified : null,
        initialSavedSnapshot: !recovered && file.content === snapshot.content && file.name === snapshot.fileName
          ? snapshot
          : undefined,
      };
    }
  } catch {
    // Browser storage is optional.
  }

  return {
    project: createTutorialProject(),
    settings: createTutorialSettings(),
    storageKey: null,
    recoveredAt: null,
  };
}

export default function Editor() {
  const [startup] = useState(getStartupState);

  const [isFirstVisit] = useState(() => {
    try {
      return window.localStorage.getItem("inkpad/editor-visited") !== "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!isFirstVisit) return;
    try {
      window.localStorage.setItem("inkpad/editor-visited", "true");
    } catch {
      // The welcome heading is optional when browser storage is unavailable.
    }
  }, [isFirstVisit]);

  const [storageAvailable] = useState(() => FileOperations.checkAvailability().available);
  const [storageWarningDismissed, setStorageWarningDismissed] = useState(false);
  const [storageDetailsRequest, setStorageDetailsRequest] = useState({ signal: 0, userInitiated: false });
  const [saveErrorDetails, setSaveErrorDetails] = useState<{ filename: string; projectId: string; message: string } | null>(null);
  const meaningfulEditProjectIdRef = useRef<string | null>(null);
  const [projectSettings, setProjectSettings] = useState(startup.settings);
  const [currentProject, setCurrentProject] = useState(startup.project);
  const [activeFileId, setActiveFileId] = useState(startup.project.entryFile);
  const activeSource = getProjectFileSource(currentProject, activeFileId);
  // Identity of the open editor buffer. Bumped when the user switches files or
  // loads another save (resets undo history/diagnostics), but NOT when the open
  // file is merely renamed — a rename keeps the same buffer.
  const [editorBufferKey, setEditorBufferKey] = useState(0);
  const editorDocumentId = `${currentProject.id}:${editorBufferKey}`;
  const [quickFixRequest, setQuickFixRequest] = useState<EditorQuickFixRequest | null>(null);
  const clearQuickFixRequest = useCallback((request: EditorQuickFixRequest) => {
    setQuickFixRequest((pending) => pending === request ? null : pending);
  }, []);
  const [editingLine, setEditingLine] = useState<{ documentId: string; fileId: string; line: number } | null>(null);
  const handleEditingLineChange = useCallback((line: number | null) => {
    setEditingLine((previous) => {
      if (line === null) return null;
      if (previous?.documentId === editorDocumentId && previous.fileId === activeFileId && previous.line === line) return previous;
      return { documentId: editorDocumentId, fileId: activeFileId, line };
    });
  }, [activeFileId, editorDocumentId]);
  // Set false for one editor remount so an inline file rename keeps focus instead of the editor.
  const editorAutoFocusRef = useRef(true);
  // The localStorage key the current project was last saved under. When naming
  // changes move the storage name, the save path renames instead of leaving a
  // ghost entry behind.
  const activeStorageRef = useRef({ projectId: startup.project.id, fileName: startup.storageKey });
  const [isProjectFilesCollapsed, setIsProjectFilesCollapsed] = useState(() => (
    Object.keys(startup.project.files).length <= 1
  ));
  const [projectFilesPaneWidth, setProjectFilesPaneWidth] = useState(PROJECT_FILES_DEFAULT_WIDTH);
  // Set by the workspace when the editor pane is too narrow to give the Files
  // sidebar horizontal space; the sidebar then shows as a rail + overlay drawer.
  const [isFilesNarrowMode, setIsFilesNarrowMode] = useState(false);
  // Drawer visibility is tracked apart from `isProjectFilesCollapsed` so the
  // inline collapsed/width preference survives a trip through narrow mode.
  const [isFilesDrawerOpen, setIsFilesDrawerOpen] = useState(false);
  // Set while the automatic switch into focused code mode is in effect.
  const [autoFocusedCodePanel, setAutoFocusedCodePanel] = useState(false);
  const title = projectSettings.title ?? getDisplayTitleFromFilename(currentProject.entryFile);
  const [recentFiles, setRecentFiles] = useState<StoredInkDocument[]>(() => {
    try { return FileOperations.getAllFiles(); } catch { return []; }
  });
  // Keep the saved-files list in step with saves made in other tabs. The
  // project store refreshes its cache from a BroadcastChannel and notifies
  // subscribers; local writes also notify, which is harmless here.
  useEffect(() => FileOperations.subscribe(() => {
    try { setRecentFiles(FileOperations.getAllFiles()); } catch { /* storage unavailable */ }
  }), []);
  const [recoveredAt, setRecoveredAt] = useState<number | null>(startup.recoveredAt);
  const [isRecoveryBannerDismissed, setIsRecoveryBannerDismissed] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>(() => (
    isPhoneViewport() ? "preview" : "code"
  ));
  const [mobileDrawer, setMobileDrawer] = useState<MobileDrawer>(null);
  const [customSnippetDialog, setCustomSnippetDialog] = useState<CustomSnippetDialogState>({
    open: false,
  });
  const [customSnippetToDelete, setCustomSnippetToDelete] = useState<CustomSnippet | null>(null);
  // Loads the snippet dialog's code on first open, then keeps it mounted so it can animate closed.
  const [hasOpenedCustomSnippetDialog, setHasOpenedCustomSnippetDialog] = useState(false);
  if (customSnippetDialog.open && !hasOpenedCustomSnippetDialog) setHasOpenedCustomSnippetDialog(true);
  const [insertPaletteOpen, setInsertPaletteOpen] = useState(false);
  // Desktop "focus mode": a collapsed panel switches the workspace to the simplified
  // tab layout shared with mobile. Cleared when the window narrows into true mobile.
  const [focusedPanel, setFocusedPanel] = useState<FocusedPanel>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMigrationDialogOpen, setIsMigrationDialogOpen] = useState(shouldShowDomainMigrationDialog);
  const showAnalyticsConsent = useAnalyticsPreference() === null && !isMigrationDialogOpen;
  // Session-only: the sheet reopens on the tab you last used.
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("story");
  const [inlineRenameRequest, setInlineRenameRequest] = useState<{ fileId: string; key: number } | null>(null);
  const [projectDeleteTarget, setProjectDeleteTarget] = useState<string | null>(null);
  const [storySessionKey, setStorySessionKey] = useState(0);
  const [selectedCompileError, setSelectedCompileError] = useState<{
    projectId: string;
    fileId: string;
    line: number;
    message: string;
  } | null>(null);
  const [editorControlState, setEditorControlState] = useState<CodeMirrorEditorControlState>({
    canUndo: false,
    canRedo: false,
    isFindVisible: false,
  });

  const editorRef = useRef<CodeMirrorEditorHandle>(null);
  const desktopBottomPanelRef = useRef<DesktopBottomPanelHandle>(null);
  const isMobile = useIsMobile();
  const mobileKeyboardViewport = useMobileKeyboardViewport(isMobile);

  // The drawer always starts closed on entering (or leaving) narrow files mode.
  useEffect(() => {
    setIsFilesDrawerOpen(false);
  }, [isFilesNarrowMode]);

  // True mobile owns the tab layout outright; clear any desktop focus state on entry.
  useEffect(() => {
    if (!isMobile) return;
    setFocusedPanel(null);
    setAutoFocusedCodePanel(false);
    setIsFilesNarrowMode(false);
  }, [isMobile]);

  useEffect(() => {
    if (!isMobile || mobileTab === "code") {
      return;
    }

    let idleId: number | null = null;
    const timerId = window.setTimeout(() => {
      const requestIdleCallback = window.requestIdleCallback;
      if (requestIdleCallback) {
        idleId = requestIdleCallback(prefetchCodeMirrorEditor, { timeout: 1500 });
        return;
      }

      prefetchCodeMirrorEditor();
    }, 2500);

    return () => {
      window.clearTimeout(timerId);
      if (idleId !== null) {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [isMobile, mobileTab]);
  const { preferences, updatePreferences, effectiveTheme } = usePreferences();
  const snippetLibrary = useSnippetLibrary();
  
  const {
    runtimeState,
    errors,
    compiledInput,
    variables,
    variablesStale,
    isRunning,
    compileStatus,
    hasCompileResult,
    parsedGlobalTags,
    runStory,
    restartStory,
    makeChoice,
    stepBack,
    compileLive,
    compileInitial,
    commitLiveCompile,
    setPreviewVisible,
    compileNow,
    jumpToKnot,
    restoreNotice,
    restoreNoticeKnot,
    dismissRestoreNotice,
    resetProjectStory,
  } = useInkStory();

  // The live compiler only echoes edits while the preview is on screen.
  const isPreviewVisible = isMobile ? mobileTab === "preview" : focusedPanel !== "code";
  useEffect(() => {
    setPreviewVisible(isPreviewVisible);
  }, [isPreviewVisible, setPreviewVisible]);


  const {
    cancelPendingRecoveryDraft,
    getCurrentSource,
    scheduleRecoveryDraft,
  } = useEditorSourceBuffer(editorRef, activeSource);

  const getLiveProject = useCallback(() => (
    withProjectFileSource(currentProject, activeFileId, getCurrentSource())
  ), [activeFileId, currentProject, getCurrentSource]);
  const getLiveSaveSnapshot = useCallback(() => (
    projectSaveSnapshot(getLiveProject(), projectSettings)
  ), [getLiveProject, projectSettings]);
  const latestProjectRef = useRef({ getLiveProject, getLiveSaveSnapshot, settings: projectSettings });
  useLayoutEffect(() => {
    latestProjectRef.current = { getLiveProject, getLiveSaveSnapshot, settings: projectSettings };
  }, [getLiveProject, getLiveSaveSnapshot, projectSettings]);

  const hasMultipleProjectFiles = Object.keys(currentProject.files).length > 1;
  const saveSnapshot = useMemo(() => (
    projectSaveSnapshot(currentProject, projectSettings)
  ), [currentProject, projectSettings]);
  const localSaveFileName = saveSnapshot.fileName;

  const persistSaveContent = useCallback(async (snapshot: SaveSnapshot) => {
    const { fileName, content, projectId, settings } = snapshot;
    const activeStorage = activeStorageRef.current;
    const previousKey = activeStorage.projectId === projectId ? activeStorage.fileName : null;
    const draftAtStart = FileOperations.loadRecoveryDraft();
    try {
      const destination = fileName === previousKey ? null : FileOperations.loadFile(fileName);
      if (destination && tryParseInkProject(destination.content)?.id !== projectId) {
        throw new Error(`A different saved project already uses "${fileName}".`);
      }
      await FileOperations.saveFile(fileName, content, settings);
    } catch (error) {
      setSaveErrorDetails({ filename: fileName, projectId, message: describeSaveError(error) });
      throw error;
    }
    setSaveErrorDetails((current) => current?.filename === fileName && current.projectId === projectId ? null : current);

    if (previousKey && previousKey !== fileName && FileOperations.fileExists(previousKey)) {
      if (await FileOperations.deleteFileDurably(previousKey, { clearDraft: false })) {
        activeStorage.fileName = fileName;
      } else {
        console.warn(`Could not retire previous storage key "${previousKey}"; will retry on next save.`);
      }
    } else {
      activeStorage.fileName = fileName;
    }

    if (activeStorageRef.current !== activeStorage || activeStorage.projectId !== projectId) return;
    const latest = latestProjectRef.current.getLiveSaveSnapshot();
    if (!sameSaveSnapshot(snapshot, latest)) return;

    cancelPendingRecoveryDraft();
    const draft = FileOperations.loadRecoveryDraft();
    if (draft && (draft.name === fileName || draft.name === previousKey) && (
      sameSaveSnapshot(snapshot, { fileName: draft.name, projectId, content: draft.content, settings: draft.settings })
      || JSON.stringify(draft) === JSON.stringify(draftAtStart)
    )) {
      FileOperations.clearRecoveryDraft(draft.name);
    }
    setRecoveredAt(null);
    setIsRecoveryBannerDismissed(false);

    try {
      const storagePromptKey = "inkpad/first-edit-saved-details-seen";
      if (shouldOpenFirstEditSaveDetails({
        editedProjectId: meaningfulEditProjectIdRef.current,
        latestProjectId: latest.projectId,
        latestFileName: latest.fileName,
        latestContent: latest.content,
        savedFileName: fileName,
        savedContent: content,
        alreadySeen: Boolean(window.localStorage.getItem(storagePromptKey)),
      })) {
        window.localStorage.setItem(storagePromptKey, "1");
        setStorageDetailsRequest(({ signal }) => ({ signal: signal + 1, userInitiated: false }));
      }
    } catch {
      // Storage prompts are optional.
    }
  }, [cancelPendingRecoveryDraft]);

  const { saveState, saveNow, isSnapshotSaved, activateSnapshot } = useAutosave({
    snapshot: saveSnapshot,
    enabled: storageAvailable,
    initialSavedSnapshot: startup.initialSavedSnapshot,
    onSave: persistSaveContent,
  });
  const hasUnsavedChanges = useCallback(() => (
    storageAvailable && !isSnapshotSaved(getLiveSaveSnapshot())
  ), [getLiveSaveSnapshot, isSnapshotSaved, storageAvailable]);

  const openProject = useCallback((
    project: InkProject,
    settings: StoredStorySettings,
    storageKey: string | null,
  ) => {
    cancelPendingRecoveryDraft();
    activeStorageRef.current = { projectId: project.id, fileName: storageKey };
    const snapshot = projectSaveSnapshot(project, settings);
    activateSnapshot(snapshot, storageKey === snapshot.fileName && FileOperations.hasPersistedContent(storageKey, snapshot.content));
    if (storageKey) FileOperations.setActiveFile(storageKey);
    setRecoveredAt(null);
    setIsRecoveryBannerDismissed(false);
    setCurrentProject(project);
    setProjectSettings(settings);
    setActiveFileId(project.entryFile);
    setEditorBufferKey((key) => key + 1);
    setIsProjectFilesCollapsed(Object.keys(project.files).length <= 1);
    resetProjectStory();
    compileLive(projectToCompileInput(project));
  }, [activateSnapshot, cancelPendingRecoveryDraft, compileLive, resetProjectStory]);

  const discardRecoveryDraft = useCallback(() => {
    cancelPendingRecoveryDraft();
    FileOperations.clearRecoveryDraft(localSaveFileName);
    const storedName = activeStorageRef.current.fileName;
    if (storedName && storedName !== localSaveFileName) FileOperations.clearRecoveryDraft(storedName);
    setRecoveredAt(null);
    setIsRecoveryBannerDismissed(false);
  }, [cancelPendingRecoveryDraft, localSaveFileName]);

  const persistProject = useCallback((project: InkProject, settings = projectSettings) => {
    const snapshot = projectSaveSnapshot(project, settings);
    scheduleRecoveryDraft(() => snapshot, activeStorageRef.current.fileName);
    return saveNow(snapshot);
  }, [projectSettings, saveNow, scheduleRecoveryDraft]);

  const saveCurrentDocument = useCallback(async (showToast = false): Promise<boolean> => {
    if (!storageAvailable) {
      toast.error("Save failed", {
        id: "save-error",
        description: "Browser storage is unavailable. Export a backup to keep a copy.",
      });
      return false;
    }
    const activeStorage = activeStorageRef.current;
    // CodeMirror emits changes on a short delay. Check the actual buffer after
    // each write so Save and Continue also waits for edits still in that delay.
    while (activeStorageRef.current === activeStorage) {
      const snapshot = latestProjectRef.current.getLiveSaveSnapshot();
      if (!isSnapshotSaved(snapshot)) {
        scheduleRecoveryDraft(() => snapshot, activeStorage.fileName);
      }
      if (!await saveNow(snapshot)) return false;
      if (activeStorageRef.current !== activeStorage) return false;
      const latest = latestProjectRef.current.getLiveSaveSnapshot();
      if (isSnapshotSaved(latest)) {
        if (showToast) toast.success(`Saved ${latest.fileName}`);
        return true;
      }
    }
    return false;
  }, [isSnapshotSaved, saveNow, scheduleRecoveryDraft, storageAvailable]);

  // Renames a file inside the project: rekeys the files map, rewrites INCLUDE
  // references, updates the open buffer/active file if affected, and persists.
  // Renaming the entry file pins it against further name auto-follow.
  const handleRenameProjectFileById = useCallback(async (fileId: string, requestedName: string) => {
    const live = getLiveProject();
    if (!Object.prototype.hasOwnProperty.call(live.files, fileId)) {
      throw new Error(`${fileId} is not part of this project.`);
    }

    const requested = normalizeInkProjectFilePath(requestedName);
    if (!requested) {
      throw new Error(`${requestedName} is not a valid project file path.`);
    }
    const isSingleFile = Object.keys(live.files).length === 1;
    // For a one-file project the file name is also the local-save key, so it
    // must not collide with another save.
    const target = isSingleFile
      ? FileOperations.getAvailableFileName(requested, fileId)
      : requested;
    if (target === fileId) return;

    const next = renameProjectFile(live, fileId, target);
    if (next === live) {
      throw new Error(`${requestedName} is not a valid project file name.`);
    }
    const nextFilename = Object.keys(next.files)
      .find((name) => !Object.prototype.hasOwnProperty.call(live.files, name)) ?? target;

    setCurrentProject(next);
    const activeAfter = fileId === activeFileId ? nextFilename : activeFileId;
    setActiveFileId(activeAfter);

    // Apply the INCLUDE rewrite as an edit, preserving undo history.
    const activeSourceBefore = live.files[activeFileId].content;
    const activeSourceAfter = next.files[activeAfter].content;
    if (editorRef.current && activeSourceAfter !== activeSourceBefore) {
      const change = getSingleTextChange(activeSourceBefore, activeSourceAfter);
      editorRef.current.replaceRange(change.from, change.to, change.insert, "input.rename");
    }

    compileLive(projectToCompileInput(next));
    await persistProject(next);
  }, [activeFileId, compileLive, getLiveProject, persistProject]);

  const handleInlineProjectFileRename = useCallback(async (fileId: string, requestedName: string) => {
    try {
      await handleRenameProjectFileById(fileId, requestedName);
    } catch (error) {
      toast.error("Rename failed", { description: error instanceof Error ? error.message : "Unknown error" });
      throw error;
    }
  }, [handleRenameProjectFileById]);

  const handleRenameCurrentDocument = useCallback(
    (name: string) => handleInlineProjectFileRename(activeFileId, name),
    [activeFileId, handleInlineProjectFileRename],
  );

  const {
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
  } = useEditorDocumentActions({
    project: currentProject,
    settings: projectSettings,
    storageKey: activeStorageRef.current.fileName ?? localSaveFileName,
    openProject,
    getLiveProject,
    saveCurrentDocument,
    hasUnsavedChanges,
    recoveredAt,
    discardRecoveryDraft,
  });

  useSaveErrorToast({ saveState, fileName: localSaveFileName });

  // Compile the Ink source on initial load, without the typing idle timer.
  // Desktop waits for the CodeMirror chunk so the compiler worker and inkjs
  // downloads don't compete with the source becoming visible; phones open on
  // the preview, so they compile as soon as the workspace has painted.
  useEffect(() => {
    let cancelled = false;
    let frameId: number | null = null;
    let timeoutId: number | null = null;
    const scheduleCompile = () => {
      if (cancelled) return;
      frameId = window.requestAnimationFrame(() => {
        timeoutId = window.setTimeout(() => {
          if (!cancelled) {
            compileInitial(() => projectToCompileInput(latestProjectRef.current.getLiveProject()));
          }
        }, 0);
      });
    };

    if (isPhoneViewport()) {
      scheduleCompile();
    } else {
      // A failed chunk load still compiles; the editor shows its own error.
      loadCodeMirrorEditor().then(scheduleCompile, scheduleCompile);
    }

    return () => {
      cancelled = true;
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [compileInitial]);

  const handleSourceChange = useCallback((source: string) => {
    const next = withProjectFileSource(currentProject, activeFileId, source);
    if (next === currentProject) return;
    meaningfulEditProjectIdRef.current = currentProject.id;
    setCurrentProject(next);
    scheduleRecoveryDraft(() => projectSaveSnapshot(next, projectSettings), activeStorageRef.current.fileName);
    compileLive(projectToCompileInput(next));
  }, [activeFileId, compileLive, currentProject, projectSettings, scheduleRecoveryDraft]);

  const formatRecoveredAt = (timestamp: number) => {
    return new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(timestamp));
  };

  const handleExportError = useCallback((message: string, error: unknown) => {
    console.error(message, error);
    toast.error(message, { description: error instanceof Error ? error.message : "Unknown error" });
  }, []);

  const showProblems = useCallback(() => {
    setMobileTab("code");
    if (isMobile) {
      setMobileDrawer("problems");
    } else {
      setFocusedPanel((panel) => panel === null ? null : "code");
      desktopBottomPanelRef.current?.showTab("problems");
    }
  }, [isMobile]);

  const handleRestart = useCallback(() => {
    setStorySessionKey(k => k + 1);
    restartStory();
  }, [restartStory]);

  const handleSave = useCallback(() => {
    void saveCurrentDocument(true);
  }, [saveCurrentDocument]);

  const exportProjectArchive = useCallback(async (extension: ".inkpad" | ".zip") => {
    const project = getLiveProject();
    const inkpadName = getProjectExportName(project);
    const [blob, { downloadBlob }] = await Promise.all([
      createProjectBundleBlob(project, projectSettings),
      import("@/features/files/fileDownload"),
    ]);
    downloadBlob(
      blob,
      extension === ".zip" ? replaceFilenameExtension(inkpadName, ".zip") : inkpadName,
    );
  }, [getLiveProject, projectSettings]);

  const handleExportProject = useCallback(async () => {
    try {
      await exportProjectArchive(".inkpad");
    } catch (error) {
      handleExportError("Failed to export InkPad project", error);
    }
  }, [exportProjectArchive, handleExportError]);

  const handleExportProjectZip = useCallback(async () => {
    try {
      await exportProjectArchive(".zip");
    } catch (error) {
      handleExportError("Failed to export project ZIP", error);
    }
  }, [exportProjectArchive, handleExportError]);

  const switchToProjectFile = useCallback((fileId: string, options?: {
    line?: number;
    focusEditor?: boolean;
    quickFix?: Pick<EditorQuickFixRequest, "source" | "edit">;
  }) => {
    if (!Object.prototype.hasOwnProperty.call(currentProject.files, fileId)) return;

    if (fileId !== activeFileId) {
      setCurrentProject(getLiveProject());
      setActiveFileId(fileId);
      setEditorBufferKey((key) => key + 1);
    }
    setQuickFixRequest(options?.quickFix ? {
      ...options.quickFix,
      projectId: currentProject.id,
      fileId,
      selectBeforeEdit: fileId !== activeFileId,
    } : null);
    setMobileDrawer(null);
    setMobileTab("code");
    if (!isMobile && focusedPanel !== null) {
      setFocusedPanel("code");
    }
    window.setTimeout(() => {
      editorRef.current?.layout();
      if (options?.line) {
        editorRef.current?.jumpToLine(options.line, { focus: options.focusEditor });
      }
    }, 0);
  }, [
    activeFileId,
    currentProject.files,
    currentProject.id,
    getLiveProject,
    focusedPanel,
    isMobile,
  ]);

  const goToCompileError = useCallback((error: InkCompilerError, focusEditor = true) => {
    const fileId = error.fileId ?? currentProject.entryFile;
    setSelectedCompileError({ projectId: currentProject.id, fileId, line: error.line, message: error.message });
    switchToProjectFile(fileId, { line: error.line, focusEditor });
  }, [currentProject.entryFile, currentProject.id, switchToProjectFile]);

  const runEditorContextRef = useRef({ projectId: currentProject.id, activeFileId, goToCompileError });
  runEditorContextRef.current = { projectId: currentProject.id, activeFileId, goToCompileError };

  const handleRun = useCallback(async () => {
    setEditingLine(null);
    // Publish any buffered edit before taking the compile's source revision.
    editorRef.current?.flushChanges();
    const projectToCompile = getLiveProject();
    const sourceToCompile = getProjectFileSource(projectToCompile, activeFileId);
    const compileInput = projectToCompileInput(projectToCompile);
    const compileStartedAt = performance.now();
    const result = await compileNow(compileInput);
    const editorContext = runEditorContextRef.current;
    if (!result || editorContext.projectId !== currentProject.id) return;
    const compileTimeMs = performance.now() - compileStartedAt;

    if (result.runtimeStory) {
      trackStoryRun({
        result: "success",
        storyText: sourceToCompile,
        compileTimeMs,
      });
      runStory(result.runtimeStory); // Pass the freshly compiled runtime story directly
      setStorySessionKey(k => k + 1);
      setMobileTab("preview");
      if (!isMobile && focusedPanel !== null) {
        setFocusedPanel("preview");
      }
    } else {
      trackStoryRun({
        result: "compiler_error",
        storyText: sourceToCompile,
        compileTimeMs,
      });
      showProblems();
      // The phone drawer already leads with the diagnostic. Tapping its row
      // dismisses it and takes the user to the source.
      if (!isMobile && editorContext.activeFileId === activeFileId) {
        const firstError = result.errors.find((error) => error.type === "error" && !error.locationUnknown);
        if (firstError) {
          editorContext.goToCompileError(firstError);
        }
      }
    }
  }, [activeFileId, compileNow, currentProject.id, focusedPanel, getLiveProject, isMobile, runStory, showProblems]);

  // ── Naming fan-out: # title: tag → project name → {entry file, export name} ──
  // Story Title resolves from the entry file's own source (not compiled
  // globalTags, which can splice in tags from INCLUDEd files).
  const entryFileSource = getProjectFileSource(currentProject, currentProject.entryFile);
  const entryFileTags = useMemo(() => parseTagsFromSource(entryFileSource), [entryFileSource]);
  const sourceTagTitle = entryFileTags.metadata.title;
  const resolvedStoryTitle = resolveMetadata(entryFileTags, projectSettings, currentProject.entryFile).title;

  // Name and export name follow the title tag immediately (no editor impact).
  useEffect(() => {
    if (!sourceTagTitle) return;
    setCurrentProject((project) => reconcileProjectNaming(project, sourceTagTitle, { renameEntryFile: false }));
  }, [currentProject.id, sourceTagTitle]);

  // The entry-file rename leg is debounced: renaming mid-keystroke would churn
  // the storage key while the user is still typing the title tag.
  const applyEntryFileFollow = useCallback(() => {
    const live = getLiveProject();
    const next = reconcileProjectNaming(live, sourceTagTitle ?? "");
    if (next === live || next.entryFile === live.entryFile) return;
    try {
      // The entry file name doubles as the local-save key for one-file
      // projects; if another save already owns the derived name, leave the
      // file alone rather than inventing a variant the user never chose.
      if (FileOperations.getAvailableFileName(next.entryFile, live.entryFile) !== next.entryFile) return;
    } catch {
      // Storage unavailable — rename in memory only.
    }
    setCurrentProject(next);
    setActiveFileId(next.entryFile);
    scheduleRecoveryDraft(() => projectSaveSnapshot(next, projectSettings), activeStorageRef.current.fileName);
    compileLive(projectToCompileInput(next));
  }, [compileLive, getLiveProject, projectSettings, scheduleRecoveryDraft, sourceTagTitle]);

  useEffect(() => {
    const wouldRename = reconcileProjectNaming(currentProject, sourceTagTitle ?? "");
    if (wouldRename === currentProject || wouldRename.entryFile === currentProject.entryFile) return;
    const timer = window.setTimeout(applyEntryFileFollow, 1200);
    return () => window.clearTimeout(timer);
  }, [applyEntryFileFollow, currentProject, sourceTagTitle]);

  // Explicit project rename from the topbar: pins the name, fans out to the
  // file/export names immediately (a deliberate action, nothing to debounce).
  const handleProjectNameChange = useCallback((requestedName: string) => {
    const trimmed = requestedName.trim();
    if (!trimmed) return;
    const live = getLiveProject();
    const pinned = pinProjectName(live, trimmed);
    let next = reconcileProjectNaming(pinned, "");
    if (next.entryFile !== live.entryFile) {
      try {
        if (FileOperations.getAvailableFileName(next.entryFile, live.entryFile) !== next.entryFile) {
          next = reconcileProjectNaming(pinned, "", { renameEntryFile: false });
        }
      } catch {
        // Storage unavailable — keep the in-memory rename.
      }
    }
    setCurrentProject(next);
    if (next.entryFile !== live.entryFile) {
      setActiveFileId(next.entryFile);
      compileLive(projectToCompileInput(next));
    }
    void persistProject(next);
  }, [compileLive, getLiveProject, persistProject]);

  const handleRenameManagedProject = useCallback(async (fileName: string, requestedName: string) => {
    const trimmed = requestedName.trim();
    if (!trimmed) {
      throw new Error("Project name cannot be empty.");
    }

    if (fileName === localSaveFileName || fileName === activeStorageRef.current.fileName) {
      const live = getLiveProject();
      const next = reconcileProjectNaming(pinProjectName(live, trimmed), "");
      const nextStorageName = getProjectStorageName(next);
      if (FileOperations.getAvailableFileName(nextStorageName, fileName) !== nextStorageName) {
        throw new Error(`${nextStorageName} already exists.`);
      }

      const nextSettings = { ...projectSettings, title: trimmed };
      setCurrentProject(next);
      setProjectSettings(nextSettings);
      if (next.entryFile !== live.entryFile) {
        setActiveFileId(next.entryFile);
        compileLive(projectToCompileInput(next));
      }
      if (!await persistProject(next, nextSettings)) throw new Error("Could not save project name.");
      return;
    }

    const stored = FileOperations.loadFile(fileName);
    if (!stored) {
      throw new Error(`${fileName} is no longer available.`);
    }

    const storedProject = tryParseInkProject(stored.content);
    if (storedProject) {
      const nextProject = reconcileProjectNaming(pinProjectName(storedProject, trimmed), "");
      const nextStorageName = getProjectStorageName(nextProject);
      if (FileOperations.getAvailableFileName(nextStorageName, fileName) !== nextStorageName) {
        throw new Error(`${nextStorageName} already exists.`);
      }
      const nextContent = JSON.stringify(nextProject, null, 2);
      const nextSettings = { ...stored.settings, title: trimmed };
      const renamed = await FileOperations.renameFile(fileName, nextStorageName, {
        content: nextContent,
        settings: nextSettings,
      });
      if (!renamed) {
        throw new Error(`${fileName} could not be renamed. The rename was rolled back.`);
      }
      return;
    }

    const extension = fileName.toLowerCase().endsWith(".inkpad") ? ".inkpad" : ".ink";
    const nextFileName = getFilename(trimmed, extension);
    if (FileOperations.getAvailableFileName(nextFileName, fileName) !== nextFileName) {
      throw new Error(`${nextFileName} already exists.`);
    }
    const renamed = await FileOperations.renameFile(fileName, nextFileName, {
      migrateSnapshots: true,
      settings: { ...stored.settings, title: trimmed },
    });
    if (!renamed) {
      throw new Error(`${fileName} could not be renamed.`);
    }
  }, [compileLive, getLiveProject, localSaveFileName, persistProject, projectSettings]);

  const requestInlineProjectFileRename = useCallback((fileId: string) => {
    setInlineRenameRequest((request) => ({
      fileId,
      key: (request?.key ?? 0) + 1,
    }));
  }, []);

  const handleAddProjectFile = useCallback(() => {
    const existingPaths = Object.keys(currentProject.files);
    const existingLower = new Set(existingPaths.map((path) => path.toLowerCase()));
    let normalizedPath = "untitled.ink";
    for (let index = 2; existingLower.has(normalizedPath.toLowerCase()); index += 1) {
      normalizedPath = `untitled-${index}.ink`;
    }

    const projectWithLatestActiveFile = getLiveProject();
    const nextProject = {
      ...projectWithLatestActiveFile,
      files: {
        ...projectWithLatestActiveFile.files,
        [normalizedPath]: { content: "" },
      },
    };
    setCurrentProject(nextProject);
    setActiveFileId(normalizedPath);
    editorAutoFocusRef.current = false;
    setEditorBufferKey((key) => key + 1);
    scheduleRecoveryDraft(() => projectSaveSnapshot(nextProject, projectSettings), activeStorageRef.current.fileName);
    compileLive(projectToCompileInput(nextProject));
    setIsProjectFilesCollapsed(false);
    setIsFilesDrawerOpen(true);
    setMobileTab("code");
    window.setTimeout(() => {
      editorRef.current?.layout();
      editorAutoFocusRef.current = true;
      requestInlineProjectFileRename(normalizedPath);
    }, 0);
  }, [
    compileLive,
    currentProject.files,
    getLiveProject,
    projectSettings,
    requestInlineProjectFileRename,
    scheduleRecoveryDraft,
  ]);

  const handleDuplicateProjectFile = useCallback(async (fileId: string) => {
    const live = getLiveProject();
    if (!Object.prototype.hasOwnProperty.call(live.files, fileId)) {
      toast.error("Duplicate failed", { description: `${fileId} is not part of this project.` });
      return;
    }

    const nextProject = duplicateProjectFile(live, fileId);
    const newFileId = Object.keys(nextProject.files)
      .find((name) => !Object.prototype.hasOwnProperty.call(live.files, name));
    if (!newFileId) {
      toast.error("Duplicate failed", { description: `${fileId} could not be duplicated.` });
      return;
    }

    setCurrentProject(nextProject);
    setActiveFileId(newFileId);
    setEditorBufferKey((key) => key + 1);
    compileLive(projectToCompileInput(nextProject));
    setIsProjectFilesCollapsed(false);
    setIsFilesDrawerOpen(true);
    setMobileTab("code");
    window.setTimeout(() => editorRef.current?.layout(), 0);
    await persistProject(nextProject);
  }, [
    compileLive,
    getLiveProject,
    persistProject,
  ]);

  const handleRequestDeleteProjectFile = useCallback((fileId: string) => {
    const live = getLiveProject();
    if (fileId === live.entryFile) {
      toast.error("Entry file cannot be deleted", { description: "Rename or edit the entry file instead, or delete another project file." });
      return;
    }
    if (Object.keys(live.files).length <= 1) {
      toast.error("File cannot be deleted", { description: "A project needs at least one Ink file." });
      return;
    }
    setProjectDeleteTarget(fileId);
  }, [getLiveProject]);

  const handleConfirmDeleteProjectFile = useCallback(async () => {
    if (!projectDeleteTarget) return;

    const fileId = projectDeleteTarget;
    const live = getLiveProject();
    const nextProject = deleteProjectFile(live, fileId);
    if (nextProject === live) {
      setProjectDeleteTarget(null);
      toast.error("Delete failed", {
        description: fileId === live.entryFile
          ? "The project entry file cannot be deleted."
          : `${fileId} could not be deleted.`,
      });
      return;
    }

    const nextActiveFileId = fileId === activeFileId
      ? nextProject.entryFile
      : activeFileId;

    setProjectDeleteTarget(null);
    setCurrentProject(nextProject);
    setActiveFileId(nextActiveFileId);
    if (nextActiveFileId !== activeFileId) {
      setEditorBufferKey((key) => key + 1);
    }
    compileLive(projectToCompileInput(nextProject));
    await persistProject(nextProject);
  }, [
    activeFileId,
    compileLive,
    getLiveProject,
    persistProject,
    projectDeleteTarget,
  ]);

  const handleNavigateToKnot = useCallback((knotName: string) => {
    trackNavigatorUsed("knot");

    const liveProject = getLiveProject();
    for (const fileId of getSortedProjectFileIds(liveProject)) {
      const symbol = buildSymbolTable(getProjectFileSource(liveProject, fileId), fileId)
        .symbols
        .find((item) => item.kind === "knot" && item.name === knotName);
      if (symbol) {
        switchToProjectFile(fileId, { line: symbol.range.startLineNumber });
        break;
      }
    }
    
    // Also jump to knot in story preview if running
    if (isRunning) {
      jumpToKnot(knotName);
    }
  }, [getLiveProject, isRunning, jumpToKnot, switchToProjectFile]);

  const getExportSnapshot = useCallback(() => {
    const project = getLiveProject();
    return {
      source: getProjectFileSource(project, activeFileId),
      compileInput: projectToCompileInput(project),
      title,
      author: projectSettings.author ?? "",
      filename: activeFileId,
      createSourceBundle: () => createProjectBundleBlob(project, projectSettings),
    };
  }, [activeFileId, getLiveProject, projectSettings, title]);
  const { exportInk, exportJson, exportHtml, isExporting } = useStoryExport({
    getSnapshot: getExportSnapshot,
    onError: handleExportError,
  });

  const handleNavigateToSymbol = useCallback((symbol: InkSymbol) => {
    switchToProjectFile(symbol.fileId, { line: symbol.range.startLineNumber });
  }, [switchToProjectFile]);

  const handleErrorClick = useCallback((error: EditorDiagnostic) => {
    if (error.source === "inkjs" && error.type === "error") {
      goToCompileError(error);
      return;
    }
    const fileId = error.fileId ?? activeFileId;
    switchToProjectFile(fileId, { line: getEditorDiagnosticLine(error) });
  }, [activeFileId, goToCompileError, switchToProjectFile]);

  const handleToggleFind = useCallback(() => {
    setMobileDrawer(null);
    setMobileTab("code");
    window.setTimeout(() => {
      if (editorControlState.isFindVisible) {
        editorRef.current?.closeFind();
      } else {
        editorRef.current?.openFind();
      }
    }, 0);
  }, [editorControlState.isFindVisible]);

  // Story settings (stored title fallback, author, export options). Never
  // touches the project name — that's the topbar's job, and the two are
  // independent now.
  const handleProjectSettingsChange = useCallback(async (updates: StoredStorySettings) => {
    const { getLiveProject, settings } = latestProjectRef.current;
    const nextSettings = { ...settings, ...updates };
    latestProjectRef.current.settings = nextSettings;
    setProjectSettings(nextSettings);
    await persistProject(getLiveProject(), nextSettings);
  }, [persistProject]);

  const effectiveStoryTypeface: HtmlExportFont =
    projectSettings.storyTypeface
    ?? projectSettings.htmlExport?.font
    ?? DEFAULT_HTML_EXPORT_APPEARANCE.font;

  const handleStoryTypefaceChange = useCallback((storyTypeface: HtmlExportFont) => {
    void handleProjectSettingsChange({
      storyTypeface,
      htmlExport: projectSettings.htmlExport
        ? { ...projectSettings.htmlExport, font: storyTypeface }
        : undefined,
    });
  }, [projectSettings.htmlExport, handleProjectSettingsChange]);

  const handleWriteTag = useCallback((field: MetadataField, value: string | null) => {
    const current = getCurrentSource();
    const newSource = value === null
      ? removeTopLevelTag(current, field)
      : setTopLevelTag(current, field, value);
    if (newSource === current) return;
    const change = getSingleTextChange(current, newSource);

    if (editorRef.current) {
      editorRef.current.replaceRange(change.from, change.to, change.insert, "input.metadata");
      return;
    }

    handleSourceChange(newSource);
  }, [getCurrentSource, handleSourceChange]);

  const handleSetFileTheme = useCallback((theme: HtmlExportTheme) => {
    handleWriteTag("theme", theme);
  }, [handleWriteTag]);

  const resolvedExportTheme: ThemeName = preferences.previewTheme === "inkpad"
    ? effectiveTheme
    : preferences.previewTheme;
  const resolvedFromSystem = preferences.previewTheme === "inkpad" && preferences.theme === "system";

  const handleJumpToTagLine = useCallback((field: MetadataField) => {
    const source = getCurrentSource();
    const line = findTopLevelTagLine(source, field);
    if (line !== null) {
      setIsSettingsOpen(false);
      requestAnimationFrame(() => {
        editorRef.current?.jumpToLine(line);
        editorRef.current?.focus();
      });
    }
  }, [getCurrentSource]);

  const storyMetadata = resolveMetadata(
    parsedGlobalTags,
    {
      title,
      author: projectSettings.author,
    },
    activeFileId,
  );

  const handleHtmlExport = useCallback(async (request: HtmlExportRequest) => {
    const {
      format,
      rememberChoices,
      ...htmlExport
    } = request;
    const exportingProject = activeStorageRef.current;
    const result = await exportHtml(htmlExport, format);
    if (!result.ok) return result;
    if (rememberChoices && activeStorageRef.current === exportingProject) {
      await handleProjectSettingsChange({
        htmlExport: {
          ...htmlExport,
          includeReadme: DEFAULT_HTML_EXPORT_APPEARANCE.includeReadme,
          includeSource: DEFAULT_HTML_EXPORT_APPEARANCE.includeSource,
        },
        storyTypeface: htmlExport.font,
      });
    }
    return result;
  }, [exportHtml, handleProjectSettingsChange]);

  const projectSymbolTables = useMemo(() => (
    getSortedProjectFileIds(currentProject).map((fileId) => ({
      fileId,
      table: buildSymbolTable(getProjectFileSource(currentProject, fileId), fileId),
    }))
  ), [currentProject]);
  const inkpadDiagnostics = useMemo(() => {
    const entryTable = projectSymbolTables.find(({ fileId }) => fileId === currentProject.entryFile)?.table;
    const missingStartDiagnostic = entryTable ? getMissingStartDiagnostic(entryTable) : null;
    return missingStartDiagnostic ? [missingStartDiagnostic] : [];
  }, [currentProject.entryFile, projectSymbolTables]);
  const projectSymbols = useMemo(() => (
    projectSymbolTables.flatMap(({ table }) => table.symbols)
  ), [projectSymbolTables]);
  const projectVariables = useMemo(() => (
    projectSymbolTables.flatMap(({ table }) => table.variables)
  ), [projectSymbolTables]);
  // The knot navigator reads source, not the last compile, so it is ready on
  // first paint and lists knots in files that currently fail to compile.
  const projectKnotNames = useMemo(() => (
    Array.from(new Set(
      projectSymbols.filter((symbol) => symbol.kind === "knot").map((symbol) => symbol.name),
    ))
  ), [projectSymbols]);
  const allEditorDiagnostics = useMemo<EditorDiagnostic[]>(() => ([
    ...errors.map((error) => adaptCompilerDiagnostic({
      ...error,
      source: "inkjs" as const,
      fileId: error.fileId ?? currentProject.entryFile,
    })),
    ...inkpadDiagnostics,
  ]), [currentProject.entryFile, errors, inkpadDiagnostics]);
  const editorDiagnostics = useMemo(() => {
    if (editingLine?.documentId !== editorDocumentId || editingLine.fileId !== activeFileId) return allEditorDiagnostics;
    return allEditorDiagnostics.filter((diagnostic) =>
      (diagnostic.source === "inkjs" && diagnostic.locationUnknown)
      || diagnostic.fileId !== editingLine.fileId
      || getEditorDiagnosticLine(diagnostic) !== editingLine.line,
    );
  }, [activeFileId, allEditorDiagnostics, editingLine, editorDocumentId]);
  const problemsMatchCurrentSource = useMemo(() => (
    compiledInput?.entryFile === currentProject.entryFile
    && Object.keys(compiledInput.files).length === Object.keys(currentProject.files).length
    && Object.entries(currentProject.files).every(([fileId, file]) => compiledInput.files[fileId] === file.content)
  ), [compiledInput, currentProject]);

  const getProblemHelp = (diagnostic: EditorDiagnostic) => {
    if (diagnostic.source !== "inkjs" || diagnostic.hint) return undefined;

    const { code, targetName, fileId, line } = diagnostic;
    const divertTarget = code === UNRESOLVED_DIVERT_CODE ? targetName : undefined;
    if (!divertTarget && code !== LOOSE_END_CODE) return undefined;

    const hint = divertTarget
      ? "Check the destination’s spelling or define the missing knot or stitch."
      : "Continue with a choice or divert, or use -> DONE to stop this flow.";
    if (!problemsMatchCurrentSource) return { hint };

    const source = getProjectFileSource(currentProject, fileId).replace(/\r\n?/g, "\n");
    let fix: InkQuickFix | undefined;
    if (divertTarget) {
      const fixes = getUnresolvedDivertFixes(source, line, divertTarget, projectSymbols, fileId);
      fix = fixes.find(({ kind }) => kind === "replace-target") ?? fixes[0];
    } else {
      const edit = getAddLooseEndDivertEdit(source, line, "DONE");
      if (edit) fix = { label: "Add -> DONE", edit };
    }

    if (!fix) return { hint };

    const { label, edit } = fix;
    return {
      hint,
      action: {
        label,
        apply: () => {
          // The editor can have live input that has yet to reach React state.
          const activeDocument = activeSource.replace(/\r\n?/g, "\n");
          const liveSource = getCurrentSource();
          if (liveSource !== activeDocument && liveSource !== activeSource) return;
          switchToProjectFile(fileId, { quickFix: { source, edit } });
        },
      },
    };
  };

  const hasDeferredDiagnostics = editorDiagnostics.length < allEditorDiagnostics.length;
  const compilerDiagnostics = editorDiagnostics.filter(e => e.source === "inkjs");
  const compileErrors = compilerDiagnostics.filter(e => e.type === "error");
  const errorCount = compileErrors.length;
  const warningCount = compilerDiagnostics.filter(e => e.type === "warning").length;
  const locatedErrors = compileErrors.filter((error) => !error.locationUnknown);
  const locatedErrorCount = locatedErrors.length;
  const selectedErrorIndex = selectedCompileError?.projectId === currentProject.id
    ? locatedErrors.findIndex((error) => (
      (error.fileId ?? currentProject.entryFile) === selectedCompileError.fileId
      && error.line === selectedCompileError.line
      && error.message === selectedCompileError.message
    ))
    : -1;
  const stepThroughErrors = (direction: 1 | -1) => {
    const nextIndex = selectedErrorIndex === -1
      ? (direction === 1 ? 0 : locatedErrorCount - 1)
      : (selectedErrorIndex + direction + locatedErrorCount) % locatedErrorCount;
    goToCompileError(locatedErrors[nextIndex], false);
  };

  const handleErrorPanelOpened = useCallback(() => {
    trackErrorPanelOpened(errorCount + warningCount);
  }, [errorCount, warningCount]);

  const handlePanelLayoutChanged = useCallback((layout: PanelLayout) => {
    trackPanelLayoutChanged(layout);
  }, []);

  const handleMobileTabChanged = useCallback((tab: AnalyticsMobileTab) => {
    trackMobileTabChanged(tab);
  }, []);

  const handleInsertSnippet = useCallback((snippet: InkSnippet) => {
    editorRef.current?.insertSnippet(snippet.desktopSnippet);
    if (isMobile) {
      setMobileTab("code");
    }
    trackSnippetInserted(
      ANALYTICS_SNIPPET_TYPES.has(snippet.id) ? (snippet.id as SnippetType) : "custom",
    );
  }, [isMobile]);

  const handleInsertSyntax = useCallback((insert: CodeMirrorEditorInsertOptions) => {
    editorRef.current?.insertTextAtCursor(insert);
  }, []);

  const handleHideSidePanelTab = useCallback((_tab: DockSidePanelTab) => {
    updatePreferences({ showVariablesInspector: false });
    toast("Variables inspector hidden", {
      description: "Turn it back on in Settings → Editor.",
    });
  }, [updatePreferences]);

  const handleCreateCustomSnippet = useCallback(() => {
    setCustomSnippetDialog({ open: true, mode: "create" });
  }, []);

  const handleEditCustomSnippet = useCallback((snippet: CustomSnippet) => {
    setCustomSnippetDialog({ open: true, mode: "edit", snippet });
  }, []);

  const handleSubmitCustomSnippet = useCallback((input: CustomSnippetInput) => {
    if (!customSnippetDialog.open) return;

    if (customSnippetDialog.mode === "edit") {
      snippetLibrary.updateCustomSnippet(customSnippetDialog.snippet.id, input);
    } else {
      snippetLibrary.addCustomSnippet(input);
    }

    setCustomSnippetDialog({ open: false });
    toast.success("Snippet saved");
  }, [customSnippetDialog, snippetLibrary]);

  const handleConfirmDeleteCustomSnippet = useCallback(() => {
    if (customSnippetToDelete) {
      snippetLibrary.removeCustomSnippet(customSnippetToDelete.id);
    }
    setCustomSnippetToDelete(null);
  }, [customSnippetToDelete, snippetLibrary]);

  const projectFileIds = useMemo(() => getSortedProjectFileIds(currentProject), [currentProject]);
  const mobileCodeTabLabel = projectFileIds.length > 1 ? (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="shrink-0 leading-none">Code</span>
      <span className="shrink-0 text-[0.75rem] leading-none text-text-secondary">·</span>
      <span className="min-w-0 truncate text-[0.75rem] leading-none text-text-secondary">
        {activeFileId}
      </span>
    </span>
  ) : (
    "Code"
  );
  const mobileCodeTabMenu = (
    <DropdownMenuContent align="end" className="w-64 border-border-color bg-panel-bg">
      {projectFileIds.length > 1 && projectFileIds.map((fileId) => {
        const isActive = fileId === activeFileId;
        const isEntry = fileId === currentProject.entryFile;
        return (
          <DropdownMenuItem
            key={fileId}
            onClick={() => switchToProjectFile(fileId)}
            className="cursor-pointer"
            aria-current={isActive ? "page" : undefined}
          >
            <FileText className={isActive ? "text-accent-blue" : "text-text-secondary"} />
            <span className={cn(
              "min-w-0 flex-1 truncate font-sans text-[0.8125rem] leading-5 text-text-primary",
              isActive && "font-medium text-text-emphasis",
            )}>
              {fileId}
            </span>
            {isActive && (
              <span className="text-[0.6875rem] font-medium leading-none text-text-secondary">Current</span>
            )}
          </DropdownMenuItem>
        );
      })}
      {projectFileIds.length > 1 && (
        <DropdownMenuSeparator className="bg-border-color" />
      )}
      <DropdownMenuItem onClick={handleAddProjectFile} className="cursor-pointer">
        <FilePlus2 className="h-4 w-4" />
        New ink file
      </DropdownMenuItem>
      {projectFileIds.length > 0 && (
        <>
          <DropdownMenuSeparator className="bg-border-color" />
          <DropdownMenuItem onClick={() => handleDuplicateProjectFile(activeFileId)} className="cursor-pointer">
            <Copy className="h-4 w-4" />
            Duplicate current file
          </DropdownMenuItem>
          {activeFileId === currentProject.entryFile ? (
            <DropdownMenuItem
              disabled
              className="text-text-secondary opacity-100 data-[disabled]:opacity-100"
            >
              <Lock className="h-4 w-4" />
              Entry file cannot be deleted
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onClick={() => handleRequestDeleteProjectFile(activeFileId)}
              className="cursor-pointer text-error focus:text-error"
            >
              <Trash2 className="h-4 w-4" />
              Delete current file
            </DropdownMenuItem>
          )}
        </>
      )}
      <DropdownMenuItem onClick={handleNew} className="cursor-pointer">
        <File className="h-4 w-4" />
        New project
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
  const errorNavigation = locatedErrorCount > 1 ? (
    <div role="group" aria-label="Navigate compile errors" className="flex shrink-0 items-center gap-0.5">
      <span aria-live="polite" className="px-1.5 text-[0.75rem] tabular-nums text-text-emphasis">
        {selectedErrorIndex === -1 ? `${locatedErrorCount} errors` : `Error ${selectedErrorIndex + 1} of ${locatedErrorCount}`}
      </span>
      {([
        { label: "Previous error", icon: ChevronUp, direction: -1 },
        { label: "Next error", icon: ChevronDown, direction: 1 },
      ] as const).map(({ label, icon: Icon, direction }) => (
        <Tooltip key={label}>
          <TooltipTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className={isMobile ? "h-9 w-10" : "h-8 w-8"} aria-label={label} onClick={() => stepThroughErrors(direction)}>
              <Icon className="h-4 w-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{label}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  ) : null;
  const showEditorHeader = !isMobile && focusedPanel === null;
  const editorPane = (
    <div className={`${isMobile ? "flex-col" : "flex-row"} relative flex h-full min-h-0 bg-editor-bg`}>
      {!isMobile && (
        <ProjectFilesPane
          fileIds={projectFileIds}
          activeFileId={activeFileId}
          entryFileId={currentProject.entryFile}
          isCollapsed={isProjectFilesCollapsed}
          paneWidth={projectFilesPaneWidth}
          inlineRenameRequest={inlineRenameRequest}
          presentation={isFilesNarrowMode ? "drawer" : "inline"}
          isDrawerOpen={isFilesDrawerOpen}
          onDrawerOpenChange={setIsFilesDrawerOpen}
          onCollapsedChange={setIsProjectFilesCollapsed}
          onPaneWidthChange={setProjectFilesPaneWidth}
          onAddProjectFile={handleAddProjectFile}
          onNewProject={handleNew}
          onOpenProjectFile={switchToProjectFile}
          onRenameProjectFile={handleInlineProjectFileRename}
          onRequestRenameProjectFile={requestInlineProjectFileRename}
          onDuplicateProjectFile={handleDuplicateProjectFile}
          onRequestDeleteProjectFile={handleRequestDeleteProjectFile}
        />
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {!showEditorHeader && errorNavigation && (
          <div className="flex shrink-0 justify-end border-b border-border-color bg-panel-bg px-2">
            {errorNavigation}
          </div>
        )}
        <div className="min-h-0 flex-1">
          <CodeEditorPane
            editorRef={editorRef}
            value={activeSource}
            onChange={handleSourceChange}
            onEditCommit={commitLiveCompile}
            onEditingLineChange={handleEditingLineChange}
            onControlStateChange={setEditorControlState}
            errors={editorDiagnostics}
            quickFixRequest={quickFixRequest?.projectId === currentProject.id ? quickFixRequest : null}
            onQuickFixComplete={clearQuickFixRequest}
            symbols={projectSymbols}
            variables={projectVariables}
            onNavigateToSymbol={handleNavigateToSymbol}
            snippets={snippetLibrary.snippets}
            fileId={activeFileId}
            documentId={editorDocumentId}
            fileName={activeFileId}
            isMobileLayout={isMobile}
            autoFocus={editorAutoFocusRef.current}
            showHeader={showEditorHeader}
            fontSize={preferences.editorFontSize}
            wordWrap={preferences.wordWrap}
            onRenameFile={(nextName) => handleInlineProjectFileRename(activeFileId, nextName)}
            headerActions={!isMobile ? (
              <>
                {errorNavigation}
                <InsertPalette
                  snippets={snippetLibrary.snippets}
                  onInsertSyntax={handleInsertSyntax}
                  onInsertSnippet={handleInsertSnippet}
                  customSnippets={snippetLibrary.customSnippets}
                  onCreateCustomSnippet={handleCreateCustomSnippet}
                  onEditCustomSnippet={handleEditCustomSnippet}
                  onDeleteCustomSnippet={setCustomSnippetToDelete}
                  open={insertPaletteOpen}
                  onOpenChange={setInsertPaletteOpen}
                />
              </>
            ) : undefined}
            isPhone={isMobile}
            isVisible={!isMobile || mobileTab === "code"}
          />
        </div>
      </div>
    </div>
  );

  const renderPreviewPane = (isProblemsVisible: boolean) => (
    <StoryPreview
      runtimeState={runtimeState}
      isFirstVisit={isFirstVisit}
      onOpenStorageDetails={() => setStorageDetailsRequest(({ signal }) => ({ signal: signal + 1, userInitiated: true }))}
      restoreNotice={restoreNotice}
      restoreNoticeKnot={restoreNoticeKnot}
      onDismissRestoreNotice={dismissRestoreNotice}
      showHeader={!isMobile && focusedPanel === null}
      previewMode={projectSettings.previewMode ?? "transcript"}
      previewFontSize={preferences.previewFontSize}
      previewTheme={preferences.previewTheme}
      storyTypeface={effectiveStoryTypeface}
      metadata={storyMetadata}
      sessionKey={storySessionKey}
      hasErrors={compileStatus === "error" && errorCount > 0}
      isStale={variablesStale}
      errorCount={errorCount}
      onViewProblems={isProblemsVisible ? undefined : () => {
        showProblems();
        desktopBottomPanelRef.current?.focus();
      }}
      onMakeChoice={makeChoice}
      onStepBack={stepBack}
      onRun={handleRun}
      onRestart={handleRestart}
    />
  );

  // Until the first compile lands, empty analysis means "not checked yet".
  const analysisPending = !hasCompileResult;
  const problemsPane = (
    <ErrorPanel
      errors={editorDiagnostics}
      compileStatus={compileStatus}
      pending={analysisPending}
      hasDeferredDiagnostics={hasDeferredDiagnostics}
      onErrorClick={handleErrorClick}
      getProblemHelp={getProblemHelp}
    />
  );

  const compactProblemsPane = (
    <ErrorPanel
      errors={editorDiagnostics}
      compileStatus={compileStatus}
      pending={analysisPending}
      hasDeferredDiagnostics={hasDeferredDiagnostics}
      onErrorClick={handleErrorClick}
      getProblemHelp={getProblemHelp}
      showHeader={false}
      showCompactStatus={false}
    />
  );

  const mobileProblemsPane = (
    <ErrorPanel
      errors={editorDiagnostics}
      compileStatus={compileStatus}
      pending={analysisPending}
      hasDeferredDiagnostics={hasDeferredDiagnostics}
      onErrorClick={handleErrorClick}
      getProblemHelp={getProblemHelp}
      showHeader={false}
    />
  );

  const variablesPane = <VariableInspector variables={variables} pending={analysisPending} isStale={variablesStale} hasErrors={errorCount > 0} />;
  const compactVariablesPane = <VariableInspector variables={variables} showHeader={false} pending={analysisPending} isStale={variablesStale} hasErrors={errorCount > 0} />;


  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const hasCommandModifier = event.metaKey || event.ctrlKey;
      if (!hasCommandModifier || event.shiftKey) {
        return;
      }

      // New project is Mod+Alt+N because browsers keep Mod+N for a new window.
      // On macOS match the physical key, since Option+N types a dead key rather
      // than "n". Elsewhere Ctrl+Alt doubles as AltGr (AltGr+N types "ń" on a
      // Polish layout), so only act when the key really produced "n".
      if (event.altKey) {
        const isNewProjectKey = isApplePlatform()
          ? event.code === "KeyN"
          : event.key.toLowerCase() === "n" && !event.getModifierState("AltGraph");
        if (isNewProjectKey) {
          event.preventDefault();
          handleNew();
        }
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        handleSave();
      } else if (key === "enter") {
        event.preventDefault();
        handleRun();
      } else if (key === "o") {
        event.preventDefault();
        handleOpenFromDisk();
      }
    };

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [handleNew, handleOpenFromDisk, handleRun, handleSave]);

  return (
    <main
      className="flex h-dvh flex-col bg-editor-bg text-text-primary"
      style={mobileKeyboardViewport ? {
        // `dvh` and `innerHeight` can describe different viewports in iOS browsers.
        height: mobileKeyboardViewport.height,
        position: "relative",
        top: mobileKeyboardViewport.offsetTop,
      } : undefined}
    >
      {IS_LEGACY_SHADOWBOX_HOST && (
        <LegacyDomainBanner onBackUp={() => setIsMigrationDialogOpen(true)} />
      )}
      <TopMenu
        title={currentProject.name}
        knots={projectKnotNames}
        onNew={handleNew}
        onNewFile={handleAddProjectFile}
        onOpen={handleOpenFromDisk}
        recentFiles={recentFiles}
        currentFileName={activeFileId}
        currentSaveFileName={localSaveFileName}
        exportMetadata={storyMetadata}
        savedHtmlExport={projectSettings.htmlExport}
        storyTypeface={effectiveStoryTypeface}
        onOpenRecent={handleOpenRecent}
        onSave={handleSave}
        onDuplicateProject={handleDuplicateProject}
        onManageSaves={() => setIsLocalSavesOpen(true)}
        onTitleChange={handleProjectNameChange}
        onRun={handleRun}
        onOpenSettings={() => setIsSettingsOpen(true)}
        isTutorialOpen={isTutorialOpen}
        hasTutorial={hasTutorial}
        onOpenTutorial={handleOpenTutorial}
        onResetTutorial={handleResetTutorial}
        onExportInk={exportInk}
        onExportProject={handleExportProject}
        onExportProjectZip={handleExportProjectZip}
        onExportJson={exportJson}
        resolvedTheme={resolvedExportTheme}
        resolvedFromSystem={resolvedFromSystem}
        onExportHtml={handleHtmlExport}
        onSetFileTheme={handleSetFileTheme}
        onStoryTypefaceChange={handleStoryTypefaceChange}
        isExporting={isExporting}
        hasMultipleFiles={hasMultipleProjectFiles}
        onNavigateToKnot={handleNavigateToKnot}
        saveState={saveState}
        openStorageDetailsSignal={storageDetailsRequest.signal}
        focusRequestedStorageDetails={storageDetailsRequest.userInitiated}
        saveErrorMessage={saveErrorDetails?.filename === localSaveFileName && saveErrorDetails.projectId === currentProject.id
          ? saveErrorDetails.message
          : undefined}
      />

      <Suspense fallback={null}>
        {isSettingsOpen && (
          <LazySettingsSheet
            open={isSettingsOpen}
            onOpenChange={setIsSettingsOpen}
            activeTab={settingsTab}
            onActiveTabChange={setSettingsTab}
            parsedGlobalTags={parsedGlobalTags}
            currentFileName={activeFileId}
            storyTitle={resolvedStoryTitle}
            author={projectSettings.author}
            previewMode={projectSettings.previewMode ?? "transcript"}
            storyTypeface={effectiveStoryTypeface}
            onWriteTag={handleWriteTag}
            onStoryDetailsChange={(updates) => {
              void handleProjectSettingsChange(updates);
            }}
            onStoryTypefaceChange={handleStoryTypefaceChange}
            onRenameFile={handleRenameCurrentDocument}
            hasMultipleFiles={hasMultipleProjectFiles}
            onPreviewModeChange={(previewMode) => {
              void handleProjectSettingsChange({ previewMode });
            }}
            onJumpToTagLine={handleJumpToTagLine}
          />
        )}

        {isDuplicateProjectOpen && (
          <LazyFileActionDialog
            mode="duplicate-project"
            initialName={`${currentProject.name} (copy)`}
            extension={duplicateProjectExtension}
            onOpenChange={setIsDuplicateProjectOpen}
            onConfirm={handleConfirmDuplicateProject}
          />
        )}

        {isLocalSavesOpen && (
          <LazyLocalSavesDialog
            open={isLocalSavesOpen}
            files={recentFiles}
            currentFileName={localSaveFileName}
            storageAvailable={storageAvailable}
            onOpenChange={setIsLocalSavesOpen}
            onOpenFile={handleOpenManagedFile}
            onRenameProject={handleRenameManagedProject}
            onDuplicateFile={handleDuplicateLocalFile}
            onDeleteFile={setDeleteTarget}
            onDeleteFiles={handleDeleteLocalFiles}
            onExport={exportInk}
          />
        )}

        {isMigrationDialogOpen && (
          <LazyDomainMigrationDialog
            open={isMigrationDialogOpen}
            projects={recentFiles}
            onOpenChange={(open) => {
              setIsMigrationDialogOpen(open);
              // Any close snoozes the auto-open for a day (no-op once suppressed).
              if (!open) snoozeMigrationNotice();
            }}
            onOpenProjectManager={() => {
              setIsMigrationDialogOpen(false);
              snoozeMigrationNotice();
              setIsLocalSavesOpen(true);
            }}
            onDontShowAgain={() => {
              suppressMigrationNotice("dismissed");
              setIsMigrationDialogOpen(false);
            }}
            onExported={() => suppressMigrationNotice("exported")}
          />
        )}
      </Suspense>

      {showAnalyticsConsent && <UsageStatsNotice />}

      <AlertDialog open={projectDeleteTarget !== null} onOpenChange={(open) => {
        if (!open) {
          setProjectDeleteTarget(null);
        }
      }}>
        <AlertDialogContent className="bg-panel-bg border-border-color text-text-primary">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete project file?</AlertDialogTitle>
            <AlertDialogDescription className="text-text-secondary">
              {projectDeleteTarget
                ? `${projectDeleteTarget} will be removed from this InkPad project. This cannot be undone.`
                : "This file will be removed from this InkPad project."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="ghost" onClick={() => setProjectDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleConfirmDeleteProjectFile}
              className="bg-error text-editor-bg hover:brightness-110"
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={customSnippetToDelete !== null} onOpenChange={(open) => {
        if (!open) {
          setCustomSnippetToDelete(null);
        }
      }}>
        <AlertDialogContent className="bg-panel-bg border-border-color text-text-primary">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {customSnippetToDelete
                ? `Delete “${customSnippetToDelete.label}”?`
                : "Delete snippet?"}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-text-secondary">
              This custom snippet will be removed from this browser.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="ghost" onClick={() => setCustomSnippetToDelete(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleConfirmDeleteCustomSnippet}
              className="bg-error text-editor-bg hover:brightness-110"
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {hasOpenedCustomSnippetDialog && (
      <Suspense fallback={null}>
      <LazyCustomSnippetDialog
        open={customSnippetDialog.open}
        mode={customSnippetDialog.open ? customSnippetDialog.mode : "create"}
        initialValue={
          customSnippetDialog.open && customSnippetDialog.mode === "edit"
            ? customSnippetDialog.snippet
            : undefined
        }
        onOpenChange={(open) => {
          if (!open) {
            setCustomSnippetDialog({ open: false });
          }
        }}
        onSubmit={handleSubmitCustomSnippet}
      />
      </Suspense>
      )}

      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => {
        if (!open) {
          setDeleteTarget(null);
        }
      }}>
        <AlertDialogContent className="bg-panel-bg border-border-color text-text-primary">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete project?</AlertDialogTitle>
            <AlertDialogDescription className="text-text-secondary">
              {deleteTarget
                ? `${deleteTarget} and its included Ink files will be removed from this browser. This cannot be undone.`
                : "This project will be removed from this browser. This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleConfirmDeleteLocalFile}
              className="bg-error text-editor-bg hover:brightness-110"
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {!storageAvailable && !storageWarningDismissed && (
        <div className="flex items-center justify-between gap-3 border-b border-border-color bg-error/10 px-4 py-2 text-[0.8125rem] text-text-emphasis">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0 text-error" />
            <span className="text-error font-medium">Browser storage unavailable.</span>
            <span className="text-text-secondary hidden sm:inline">Autosave is disabled. Your work is active in this session — export your .ink file before closing this tab.</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => exportInk()}
              className="h-7 px-2 text-[0.75rem] text-error hover:bg-error/10 hover:text-error"
            >
              Export now
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setStorageWarningDismissed(true)}
              className="h-7 px-2 text-[0.75rem] text-text-secondary hover:bg-accent"
            >
              <X className="h-3.5 w-3.5" />
              <span className="sr-only">Dismiss</span>
            </Button>
          </div>
        </div>
      )}

      {recoveredAt !== null && !isRecoveryBannerDismissed && (
        <div className="flex items-center justify-between gap-3 border-b border-border-color bg-amber-500/10 px-4 py-2 text-[0.8125rem] text-text-emphasis">
          <div className="min-w-0">
            <span className="font-medium text-warning">Recovered unsaved changes</span>
            <span className="text-text-secondary"> from {formatRecoveredAt(recoveredAt)} in {activeFileId}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => saveCurrentDocument(true)}
              className="h-7 px-2 text-[0.75rem] hover:bg-accent"
            >
              Save now
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsRecoveryBannerDismissed(true)}
              className="h-7 px-2 text-[0.75rem] text-text-secondary hover:bg-accent"
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={pendingAction !== null} onOpenChange={(open) => {
        if (!open && !isSavingBeforeAction) {
          setPendingAction(null);
        }
      }}>
        <AlertDialogContent className="bg-panel-bg border-border-color text-text-primary">
          <AlertDialogHeader>
            <AlertDialogTitle>Save changes first?</AlertDialogTitle>
            <AlertDialogDescription className="text-text-secondary">
              {pendingAction
                ? `You have unsaved changes in ${activeFileId}. Save before you ${pendingAction.label}?`
                : `You have unsaved changes in ${activeFileId}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              variant="ghost"
              onClick={() => setPendingAction(null)}
              disabled={isSavingBeforeAction}
            >
              Cancel
            </Button>
            <Button
              variant="outline"
              onClick={handleDiscardAndContinue}
              disabled={isSavingBeforeAction}
              className="border-border-color"
            >
              Discard
            </Button>
            <Button
              onClick={handleSaveAndContinue}
              disabled={isSavingBeforeAction}
              className="bg-success text-editor-bg hover:brightness-110"
            >
              {isSavingBeforeAction ? "Saving..." : "Save and continue"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      
      <EditorWorkspace
        isMobile={isMobile}
        mobileKeyboardViewport={mobileKeyboardViewport}
        mobileTab={mobileTab}
        setMobileTab={setMobileTab}
        mobileDrawer={mobileDrawer}
        setMobileDrawer={setMobileDrawer}
        focusedPanel={focusedPanel}
        setFocusedPanel={setFocusedPanel}
        setIsFilesNarrowMode={setIsFilesNarrowMode}
        autoFocusedCodePanel={autoFocusedCodePanel}
        setAutoFocusedCodePanel={setAutoFocusedCodePanel}
        editorPane={editorPane}
        renderPreviewPane={renderPreviewPane}
        mobileCodeTabLabel={mobileCodeTabLabel}
        mobileCodeTabMenu={mobileCodeTabMenu}
        problemsPane={problemsPane}
        variablesPane={variablesPane}
        compactProblemsPane={compactProblemsPane}
        compactVariablesPane={compactVariablesPane}
        mobileProblemsPane={mobileProblemsPane}
        mobileVariablesPane={compactVariablesPane}
        errorCount={errorCount}
        warningCount={warningCount}
        variableCount={analysisPending || (variablesStale && variables.length === 0) ? null : variables.length}
        showVariablesInspector={preferences.showVariablesInspector}
        onHideSidePanelTab={handleHideSidePanelTab}
        onCreateCustomSnippet={handleCreateCustomSnippet}
        editorRef={editorRef}
        editorControlState={editorControlState}
        onToggleFind={handleToggleFind}
        desktopBottomPanelRef={desktopBottomPanelRef}
        onErrorPanelOpened={handleErrorPanelOpened}
        onPanelLayoutChanged={handlePanelLayoutChanged}
        onMobileTabChanged={handleMobileTabChanged}
        onCodeTabIntent={prefetchCodeMirrorEditor}
        onStepBack={stepBack}
        onRestart={handleRestart}
        canStepBack={runtimeState?.canStepBack ?? false}
        hasRuntimeState={Boolean(runtimeState)}
      />
    </main>
  );
}
