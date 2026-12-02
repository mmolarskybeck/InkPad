import { lazy, Suspense, useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { Ref } from "react";
import { TopMenu } from "@/components/editor/top-menu";
import type {
  CodeMirrorEditorHandle,
  CodeMirrorEditorControlState,
  CodeMirrorEditorInsertOptions,
  CodeMirrorEditorProps,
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
import { useAutosave } from "@/hooks/use-autosave";
import { describeSaveError, shouldOpenFirstEditSaveDetails } from "@/lib/save-feedback";
import { useEditorSourceBuffer } from "@/hooks/use-editor-source-buffer";
import { useEditorDocumentActions } from "@/hooks/use-editor-document-actions";
import { useSaveErrorToast } from "@/hooks/use-save-error-toast";
import { toast } from "sonner";
import { lazyDialog } from "@/components/editor/dialog-load-error";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMobileKeyboardViewport } from "@/hooks/use-mobile-keyboard-viewport";
import { usePreferences } from "@/components/preferences-provider";
import { useSnippetLibrary } from "@/features/snippets/snippet-library-provider";
import type { InkSnippet } from "@/features/snippets/ink-snippets";
import type {
  CustomSnippet,
  CustomSnippetInput,
} from "@/features/snippets/custom-snippets";
import { SAMPLE_STORY } from "@/data/sample-story";
import { FileOperations } from "@/lib/file-operations";
import { getDisplayTitleFromFilename, getFilename, replaceFilenameExtension } from "@/lib/filename-utils";
import { createInkDocumentId } from "@/lib/ink-document-id";
import { cn } from "@/lib/utils";
import { useStoryExport } from "@/features/export/useStoryExport";
import { AlertTriangle, ChevronDown, ChevronUp, Copy, File, FilePlus2, FileText, Lock, Trash2, X } from "lucide-react";
import type { InkCompilerError } from "@/lib/ink-compiler";
import type { InkDocument } from "@/types/ink-document";
import type { InkProject } from "@/types/ink-project";
import type { StoredInkDocument } from "@/lib/file-operations";
import type { InkCompileInput } from "@/types/worker-messages";
import type { PreviewMode } from "@/types/story-runtime";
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
  type AnalyticsMobileTab,
  type PanelLayout,
  type SnippetType,
} from "@/lib/analytics";
import { buildSymbolTable } from "@/inkLanguage/buildSymbolTable";
import type { InkSymbol } from "@/inkLanguage/inkSymbols";
import { adaptCompilerDiagnostic } from "@/inkLanguage/diagnosticAdapter";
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
  document: InkDocument;
  project: InkProject;
  activeFileId: string;
  /** The localStorage key the loaded save lives under (used to clean up on renames). */
  storageKey: string;
  recoveredAt: number | null;
}

function createProjectFromDocument(document: InkDocument): InkProject {
  return createSingleFileProject({
    id: document.id,
    name: document.title ?? getDisplayTitleFromFilename(document.filename),
    fileName: document.filename,
    content: document.source,
    explicit: document.namingExplicit ?? true,
  });
}

function getProjectFileSource(project: InkProject, fileId: string): string {
  return project.files[fileId]?.content ?? "";
}

function withProjectFileSource(project: InkProject, fileId: string, source: string): InkProject {
  return {
    ...project,
    files: {
      ...project.files,
      [fileId]: { content: source },
    },
  };
}

function getProjectCompileInput(project: InkProject): InkCompileInput {
  return projectToCompileInput(project);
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
    const startupFile = FileOperations.loadStartupFile();
    if (startupFile) {
      const isRecoveryDraft = !('lastSavedAt' in startupFile);
      const storedProject = tryParseInkProject(startupFile.content);
      if (storedProject) {
        const activeFileId = storedProject.entryFile;
        const activeSource = getProjectFileSource(storedProject, activeFileId);
        return {
          document: {
            id: storedProject.id,
            filename: activeFileId,
            title: startupFile.settings?.title ?? storedProject.name,
            source: activeSource,
            author: startupFile.settings?.author,
            htmlExport: startupFile.settings?.htmlExport,
            storyTypeface: startupFile.settings?.storyTypeface ?? startupFile.settings?.htmlExport?.font,
            previewMode: startupFile.settings?.previewMode ?? "transcript",
            updatedAt: startupFile.lastModified,
            lastSavedAt: isRecoveryDraft ? undefined : startupFile.lastSavedAt,
          },
          project: storedProject,
          activeFileId,
          storageKey: startupFile.name,
          recoveredAt: isRecoveryDraft ? startupFile.lastModified : null,
        };
      }

      const document = {
        id: createInkDocumentId(),
        filename: startupFile.name,
        title: startupFile.settings?.title ?? getDisplayTitleFromFilename(startupFile.name),
        source: startupFile.content,
        author: startupFile.settings?.author,
        htmlExport: startupFile.settings?.htmlExport,
        storyTypeface: startupFile.settings?.storyTypeface ?? startupFile.settings?.htmlExport?.font,
        previewMode: startupFile.settings?.previewMode ?? "transcript",
        updatedAt: startupFile.lastModified,
        lastSavedAt: isRecoveryDraft ? undefined : startupFile.lastSavedAt,
      } satisfies InkDocument;

      return {
        document,
        project: createProjectFromDocument(document),
        activeFileId: document.filename,
        storageKey: startupFile.name,
        recoveredAt: isRecoveryDraft ? startupFile.lastModified : null,
      };
    }
  } catch {
    // localStorage unavailable (private browsing, security settings, etc.)
  }

  const document: InkDocument = {
    id: createInkDocumentId(),
    filename: "story.ink",
    title: "Story",
    source: SAMPLE_STORY,
    namingExplicit: false,
    author: "",
    previewMode: "transcript",
  };

  return {
    document,
    project: createProjectFromDocument(document),
    activeFileId: document.filename,
    storageKey: document.filename,
    recoveredAt: null,
  };
}

export default function Editor() {
  const startupStateRef = useRef<StartupState | null>(null);
  if (!startupStateRef.current) {
    startupStateRef.current = getStartupState();
  }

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
  const latestSaveSnapshotRef = useRef<{ filename: string; content: string; projectId: string } | null>(null);

  const [currentDocument, setCurrentDocument] = useState<InkDocument>(startupStateRef.current.document);
  const [currentProject, setCurrentProject] = useState<InkProject>(startupStateRef.current.project);
  const [activeFileId, setActiveFileId] = useState(startupStateRef.current.activeFileId);
  // Identity of the open editor buffer. Bumped when the user switches files or
  // loads another save (resets undo history/diagnostics), but NOT when the open
  // file is merely renamed — a rename keeps the same buffer.
  const [editorBufferKey, setEditorBufferKey] = useState(0);
  // Set false for one editor remount so an inline file rename keeps focus instead of the editor.
  const editorAutoFocusRef = useRef(true);
  // The localStorage key the current project was last saved under. When naming
  // changes move the storage name, the save path renames instead of leaving a
  // ghost entry behind.
  const lastStorageKeyRef = useRef(startupStateRef.current.storageKey);
  const [isProjectFilesCollapsed, setIsProjectFilesCollapsed] = useState(() => (
    Object.keys(startupStateRef.current?.project.files ?? {}).length <= 1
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
  const title = currentDocument.title ?? getDisplayTitleFromFilename(currentDocument.filename);
  const [recentFiles, setRecentFiles] = useState<StoredInkDocument[]>(() => {
    try { return FileOperations.getAllFiles(); } catch { return []; }
  });
  // Keep the saved-files list in step with saves made in other tabs. The
  // project store refreshes its cache from a BroadcastChannel and notifies
  // subscribers; local writes also notify, which is harmless here.
  useEffect(() => FileOperations.subscribe(() => {
    try { setRecentFiles(FileOperations.getAllFiles()); } catch { /* storage unavailable */ }
  }), []);
  const [recoveredAt, setRecoveredAt] = useState<number | null>(startupStateRef.current.recoveredAt);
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
  const previousProjectIdRef = useRef(currentProject.id);
  const isMobile = useIsMobile();
  const mobileKeyboardViewport = useMobileKeyboardViewport(isMobile);

  useEffect(() => {
    if (
      currentProject.id === currentDocument.id
      && Object.prototype.hasOwnProperty.call(currentProject.files, currentDocument.filename)
    ) {
      return;
    }

    const nextProject = createProjectFromDocument(currentDocument);
    setCurrentProject(nextProject);
    setActiveFileId(nextProject.entryFile);
    setEditorBufferKey((key) => key + 1);
    // A rebuilt project means another save was opened (or created); its
    // storage key is the document's own filename until the next save.
    lastStorageKeyRef.current = currentDocument.filename;
  }, [currentDocument, currentProject]);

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
    variables,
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
    stopStory,
  } = useInkStory();

  // The live compiler only echoes edits while the preview is on screen.
  const isPreviewVisible = isMobile ? mobileTab === "preview" : focusedPanel !== "code";
  useEffect(() => {
    setPreviewVisible(isPreviewVisible);
  }, [isPreviewVisible, setPreviewVisible]);


  const commitBufferedSource = useCallback((latestSource: string) => {
    setCurrentProject((project) => withProjectFileSource(project, activeFileId, latestSource));
    setCurrentDocument((document) => {
      if (document.source === latestSource) {
        return document;
      }

      return {
        ...document,
        filename: activeFileId,
        source: latestSource,
        updatedAt: Date.now(),
      };
    });
  }, [activeFileId]);

  const {
    scheduleSourceState,
    resetBufferedSource,
    cancelPendingRecoveryDraft,
    scheduleRecoveryDraft,
    getCurrentSource,
  } = useEditorSourceBuffer({
    editorRef,
    fileName: currentDocument.filename,
    source: currentDocument.source,
    onSourceCommit: commitBufferedSource,
  });

  const projectFileCount = Object.keys(currentProject.files).length;
  const hasMultipleProjectFiles = projectFileCount > 1;
  const currentProjectForSave = useMemo(
    () => withProjectFileSource(currentProject, activeFileId, currentDocument.source),
    [activeFileId, currentDocument.source, currentProject],
  );
  // Every local save stores the full InkProject model as JSON — a one-file
  // story is just a one-file project. The storage key is the entry file for
  // one-file projects and the project export name for multi-file ones.
  const localSaveFileName = getProjectStorageName(currentProjectForSave);
  const localSaveContent = useMemo(
    () => JSON.stringify(currentProjectForSave, null, 2),
    [currentProjectForSave],
  );
  const initialSavedSnapshotRef = useRef<{ fileName: string; content: string; lastSavedAt?: number } | null | undefined>(undefined);
  if (initialSavedSnapshotRef.current === undefined) {
    let initialSavedSnapshot: { fileName: string; content: string; lastSavedAt?: number } | null = null;
    if (storageAvailable && startupStateRef.current?.recoveredAt === null) {
      try {
        const stored = FileOperations.loadFile(localSaveFileName);
        if (stored?.content === localSaveContent) {
          initialSavedSnapshot = {
            fileName: stored.name,
            content: stored.content,
            lastSavedAt: stored.lastSavedAt ?? stored.lastModified,
          };
        }
      } catch {
        // If the stored snapshot cannot be confirmed, autosave performs its normal initial write.
      }
    }
    initialSavedSnapshotRef.current = initialSavedSnapshot;
  }
  latestSaveSnapshotRef.current = { filename: localSaveFileName, content: localSaveContent, projectId: currentProjectForSave.id };
  const getCurrentSaveFileForAction = useCallback(() => {
    const activeSource = getCurrentSource();
    const projectForAction = withProjectFileSource(currentProject, activeFileId, activeSource);
    return {
      filename: getProjectStorageName(projectForAction),
      content: JSON.stringify(projectForAction, null, 2),
    };
  }, [activeFileId, currentProject, getCurrentSource]);

  useEffect(() => {
    if (previousProjectIdRef.current === currentProject.id) {
      return;
    }

    previousProjectIdRef.current = currentProject.id;
    setIsProjectFilesCollapsed(projectFileCount <= 1);
  }, [currentProject.id, projectFileCount]);

  // Rename-aware save core: when the computed storage key has moved (a title
  // tag auto-followed into a new file name, or the project was renamed), the
  // save is a storage-key rename — write the new key, retire the old one —
  // so Local Saves never accumulates ghost entries.
  const persistSaveContent = useCallback(async (
    filename: string,
    content: string,
    settings: {
      title?: string;
      author?: string;
      htmlExport?: InkDocument["htmlExport"];
      storyTypeface?: InkDocument["storyTypeface"];
      previewMode?: PreviewMode;
    },
  ) => {
    const previousKey = lastStorageKeyRef.current;
    let savedProjectId = latestSaveSnapshotRef.current?.projectId ?? "";
    try {
      const parsedProject = JSON.parse(content) as { id?: unknown };
      if (typeof parsedProject.id === "string") savedProjectId = parsedProject.id;
    } catch {
      // Non-project serialized content falls back to the current project identity.
    }
    try {
      await FileOperations.saveFile(filename, content, settings);
    } catch (error) {
      setSaveErrorDetails({ filename, projectId: savedProjectId, message: describeSaveError(error) });
      throw error;
    }
    setSaveErrorDetails((current) => current?.filename === filename && current.projectId === savedProjectId ? null : current);
    const latestSaveSnapshot = latestSaveSnapshotRef.current;
    try {
      const storagePromptKey = "inkpad/first-edit-saved-details-seen";
      const alreadySeen = Boolean(window.localStorage.getItem(storagePromptKey));
      if (latestSaveSnapshot && shouldOpenFirstEditSaveDetails({
        editedProjectId: meaningfulEditProjectIdRef.current,
        latestProjectId: latestSaveSnapshot.projectId,
        latestFileName: latestSaveSnapshot.filename,
        latestContent: latestSaveSnapshot.content,
        savedFileName: filename,
        savedContent: content,
        alreadySeen,
      })) {
        window.localStorage.setItem(storagePromptKey, "1");
        setStorageDetailsRequest(({ signal }) => ({ signal: signal + 1, userInitiated: false }));
      }
    } catch {
      // Storage prompts are optional when browser storage is unavailable.
    }
    let retiredPreviousKey = true;
    if (previousKey && previousKey !== filename && FileOperations.fileExists(previousKey)) {
      retiredPreviousKey = await FileOperations.deleteFileDurably(previousKey);
      if (retiredPreviousKey) {
        FileOperations.clearRecoveryDraft(previousKey);
      } else {
        console.warn(`Could not retire previous storage key "${previousKey}"; will retry on next save.`);
      }
    }
    // Keep pointing at the old key when retirement failed so the next save retries it.
    if (retiredPreviousKey) {
      lastStorageKeyRef.current = filename;
    }
    cancelPendingRecoveryDraft();
    FileOperations.clearRecoveryDraft(currentDocument.filename);
    if (filename !== currentDocument.filename) {
      FileOperations.clearRecoveryDraft(filename);
    }
    setRecoveredAt(null);
    setIsRecoveryBannerDismissed(false);
    setRecentFiles(FileOperations.getAllFiles());
  }, [cancelPendingRecoveryDraft, currentDocument.filename, setRecentFiles]);

  // Autosave system
  const autosave = useAutosave({
    fileName: localSaveFileName,
    content: localSaveContent,
    enabled: storageAvailable,
    initialSavedSnapshot: initialSavedSnapshotRef.current ?? undefined,
    onSave: async (filename, source) => {
      await persistSaveContent(filename, source, {
        title: currentDocument.title,
        author: currentDocument.author,
        htmlExport: currentDocument.htmlExport,
        storyTypeface: currentDocument.storyTypeface,
        previewMode: currentDocument.previewMode,
      });
    }
  });

  const applyLoadedProjectFile = useCallback((file: StoredInkDocument) => {
    const loadedProject = tryParseInkProject(file.content);
    if (!loadedProject) {
      return false;
    }

    const nextActiveFileId = loadedProject.entryFile;
    const nextActiveSource = getProjectFileSource(loadedProject, nextActiveFileId);

    cancelPendingRecoveryDraft();
    resetBufferedSource(nextActiveSource);
    FileOperations.setActiveFile(file.name);
    FileOperations.clearRecoveryDraft(file.name);
    FileOperations.clearRecoveryDraft(nextActiveFileId);
    setRecoveredAt(null);
    setIsRecoveryBannerDismissed(false);
    setCurrentProject(loadedProject);
    setActiveFileId(nextActiveFileId);
    setEditorBufferKey((key) => key + 1);
    lastStorageKeyRef.current = file.name;
    setCurrentDocument({
      id: loadedProject.id,
      filename: nextActiveFileId,
      title: file.settings?.title ?? loadedProject.name,
      source: nextActiveSource,
      author: file.settings?.author ?? "",
      htmlExport: file.settings?.htmlExport,
      storyTypeface: file.settings?.storyTypeface ?? file.settings?.htmlExport?.font,
      previewMode: file.settings?.previewMode ?? "transcript",
      updatedAt: Date.now(),
      lastSavedAt: file.lastSavedAt ?? file.lastModified,
    });
    setIsProjectFilesCollapsed(Object.keys(loadedProject.files).length <= 1);
    setRecentFiles(FileOperations.getAllFiles());
    stopStory();
    compileLive(getProjectCompileInput(loadedProject));
    return true;
  }, [
    cancelPendingRecoveryDraft,
    compileLive,
    resetBufferedSource,
    setIsRecoveryBannerDismissed,
    setRecoveredAt,
    stopStory,
  ]);

  const getLiveProject = useCallback(() => {
    const activeSource = editorRef.current?.getValue() ?? currentDocument.source;
    return withProjectFileSource(currentProject, activeFileId, activeSource);
  }, [activeFileId, currentDocument.source, currentProject]);
  const getLiveProjectRef = useRef(getLiveProject);
  useLayoutEffect(() => {
    getLiveProjectRef.current = getLiveProject;
  }, [getLiveProject]);

  // One save path for every project size: serialize the given project and save
  // it under its computed storage key (rename-aware via persistSaveContent).
  const persistProject = useCallback(async (project: InkProject, showToast: boolean): Promise<boolean> => {
    const filename = getProjectStorageName(project);
    const content = JSON.stringify(project, null, 2);
    try {
      await persistSaveContent(filename, content, {
        title: currentDocument.title,
        author: currentDocument.author,
        htmlExport: currentDocument.htmlExport,
        storyTypeface: currentDocument.storyTypeface,
        previewMode: currentDocument.previewMode,
      });
      setCurrentProject(project);
      setCurrentDocument((document) => ({
        ...document,
        updatedAt: Date.now(),
        lastSavedAt: Date.now(),
      }));
      autosave.markSaved(filename, content);
      if (showToast) {
        toast.success(`Saved ${filename}`);
      }
      return true;
    } catch (error) {
      toast.error("Save failed", {
        id: "save-error",
        description: error instanceof Error ? error.message : "Unknown error",
      });
      return false;
    }
  }, [
    autosave,
    currentDocument.author,
    currentDocument.htmlExport,
    currentDocument.previewMode,
    currentDocument.storyTypeface,
    currentDocument.title,
    persistSaveContent,
  ]);

  const persistProjectNow = useCallback(
    (showToast = false) => persistProject(getLiveProject(), showToast),
    [getLiveProject, persistProject],
  );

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
    if (target === fileId) {
      return { nextFilename: fileId, sourceName: fileId };
    }

    const next = renameProjectFile(live, fileId, target);
    if (next === live) {
      throw new Error(`${requestedName} is not a valid project file name.`);
    }
    const nextFilename = Object.keys(next.files)
      .find((name) => !Object.prototype.hasOwnProperty.call(live.files, name)) ?? target;

    setCurrentProject(next);
    const activeAfter = fileId === activeFileId ? nextFilename : activeFileId;
    if (fileId === activeFileId) {
      setActiveFileId(nextFilename);
      setCurrentDocument((document) => ({ ...document, filename: nextFilename, updatedAt: Date.now() }));
    }

    // INCLUDE rewrites may have touched the open buffer.
    const activeSourceBefore = live.files[activeFileId].content;
    const activeSourceAfter = next.files[activeAfter].content;
    if (activeSourceAfter !== activeSourceBefore) {
      if (editorRef.current) {
        const change = getSingleTextChange(activeSourceBefore, activeSourceAfter);
        editorRef.current.replaceRange(change.from, change.to, change.insert, "input.rename");
      } else {
        resetBufferedSource(activeSourceAfter);
        setCurrentDocument((document) => ({ ...document, source: activeSourceAfter, updatedAt: Date.now() }));
      }
    }

    FileOperations.clearRecoveryDraft(fileId);
    await persistProject(next, false);
    return { nextFilename, sourceName: fileId };
  }, [activeFileId, getLiveProject, persistProject, resetBufferedSource]);

  const renameActiveDocumentInProject = useCallback(
    (requestedName: string) => handleRenameProjectFileById(activeFileId, requestedName),
    [activeFileId, handleRenameProjectFileById],
  );

  const handleInlineProjectFileRename = useCallback(async (fileId: string, requestedName: string) => {
    try {
      await handleRenameProjectFileById(fileId, requestedName);
    } catch (error) {
      toast.error("Rename failed", { description: error instanceof Error ? error.message : "Unknown error" });
      throw error;
    }
  }, [handleRenameProjectFileById]);


  const {
    pendingAction,
    setPendingAction,
    isSavingBeforeAction,
    fileAction,
    setFileAction,
    isLocalSavesOpen,
    setIsLocalSavesOpen,
    deleteTarget,
    setDeleteTarget,
    saveCurrentDocument,
    handleNew,
    handleOpenFromDisk,
    handleOpenRecent,
    handleOpenManagedFile,
    handleSaveAndContinue,
    handleDiscardAndContinue,
    openFileActionDialog,
    handleDuplicateProject,
    getFileActionInitialName,
    getFileActionExtension,
    handleConfirmFileAction,
    handleRenameCurrentDocument,
    handleDuplicateLocalFile,
    handleDeleteLocalFiles,
    handleConfirmDeleteLocalFile,
  } = useEditorDocumentActions({
    currentDocument,
    setCurrentDocument,
    setRecentFiles,
    applyLoadedProjectFile,
    currentSaveFileName: localSaveFileName,
    getCurrentSaveFile: getCurrentSaveFileForAction,
    persistCurrentSave: persistProjectNow,
    renameActiveDocument: renameActiveDocumentInProject,
    recoveredAt,
    setRecoveredAt,
    setIsRecoveryBannerDismissed,
    autosave,
    getCurrentSource,
    cancelPendingRecoveryDraft,
    resetBufferedSource,
    compileLive,
    stopStory,
  });

  // Show error toasts for save failures
  useSaveErrorToast({
    saveState: autosave.saveState,
    fileName: localSaveFileName
  });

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
            compileInitial(() => getProjectCompileInput(getLiveProjectRef.current()));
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

  const handleSourceChange = useCallback((newSource: string) => {
    if (newSource === currentDocument.source) return;
    meaningfulEditProjectIdRef.current = currentProject.id;
    const nextProject = withProjectFileSource(currentProject, activeFileId, newSource);
    setCurrentProject(nextProject);
    scheduleRecoveryDraft(currentDocument.filename, newSource, {
      title: currentDocument.title,
      author: currentDocument.author,
      htmlExport: currentDocument.htmlExport,
      storyTypeface: currentDocument.storyTypeface,
      previewMode: currentDocument.previewMode,
    });
    scheduleSourceState(newSource);
    compileLive(getProjectCompileInput(nextProject));
  }, [
    activeFileId,
    compileLive,
    currentDocument.source,
    currentProject.id,
    currentDocument.author,
    currentDocument.filename,
    currentDocument.htmlExport,
    currentDocument.previewMode,
    currentDocument.storyTypeface,
    currentDocument.title,
    currentProject,
    scheduleRecoveryDraft,
    scheduleSourceState,
  ]);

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

  const handleSave = useCallback(async () => {
    await persistProjectNow(true);
  }, [persistProjectNow]);

  const createProjectBundleBlob = useCallback(async () => {
    const { createInkPadBundleBlob } = await import("@/lib/inkpad-bundle");
    return createInkPadBundleBlob(getLiveProject(), {
      title: currentDocument.title,
      author: currentDocument.author,
      htmlExport: currentDocument.htmlExport,
      storyTypeface: currentDocument.storyTypeface,
      previewMode: currentDocument.previewMode,
    });
  }, [
    currentDocument.author,
    currentDocument.htmlExport,
    currentDocument.previewMode,
    currentDocument.storyTypeface,
    currentDocument.title,
    getLiveProject,
  ]);

  const exportProjectArchive = useCallback(async (extension: ".inkpad" | ".zip") => {
    const [blob, { downloadBlob }] = await Promise.all([
      createProjectBundleBlob(),
      import("@/features/files/fileDownload"),
    ]);
    const inkpadName = getProjectExportName(getLiveProject());
    downloadBlob(
      blob,
      extension === ".zip" ? replaceFilenameExtension(inkpadName, ".zip") : inkpadName,
    );
  }, [createProjectBundleBlob, getLiveProject]);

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

  const switchToProjectFile = useCallback((fileId: string, options?: { line?: number; focusEditor?: boolean }) => {
    if (!Object.prototype.hasOwnProperty.call(currentProject.files, fileId)) return;

    if (fileId !== activeFileId) {
      const activeSource = editorRef.current?.getValue() ?? currentDocument.source;
      const projectWithLatestActiveFile = withProjectFileSource(currentProject, activeFileId, activeSource);
      const nextSource = getProjectFileSource(projectWithLatestActiveFile, fileId);
      setCurrentProject(projectWithLatestActiveFile);
      setActiveFileId(fileId);
      setEditorBufferKey((key) => key + 1);
      resetBufferedSource(nextSource);
      setCurrentDocument((document) => ({
        ...document,
        filename: fileId,
        source: nextSource,
        updatedAt: Date.now(),
      }));
    }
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
    currentDocument.source,
    currentProject,
    focusedPanel,
    isMobile,
    resetBufferedSource,
  ]);

  const goToCompileError = useCallback((error: InkCompilerError, focusEditor = true) => {
    const fileId = error.fileId ?? currentProject.entryFile;
    setSelectedCompileError({ projectId: currentProject.id, fileId, line: error.line, message: error.message });
    switchToProjectFile(fileId, { line: error.line, focusEditor });
  }, [currentProject.entryFile, currentProject.id, switchToProjectFile]);

  const runEditorContextRef = useRef({ projectId: currentProject.id, activeFileId, goToCompileError });
  runEditorContextRef.current = { projectId: currentProject.id, activeFileId, goToCompileError };

  const handleRun = useCallback(async () => {
    // Use the editor's value as source of truth and do immediate compile
    const sourceToCompile = editorRef.current?.getValue() ?? currentDocument.source;
    const projectToCompile = withProjectFileSource(currentProject, activeFileId, sourceToCompile);
    const compileInput = getProjectCompileInput(projectToCompile);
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
        const firstError = result.errors.find((error) => error.type === "error");
        if (firstError) {
          editorContext.goToCompileError(firstError);
        }
      }
    }
  }, [activeFileId, compileNow, currentDocument.source, currentProject, focusedPanel, isMobile, runStory, showProblems]);

  // ── Naming fan-out: # title: tag → project name → {entry file, export name} ──
  // Story Title resolves from the entry file's own source (not compiled
  // globalTags, which can splice in tags from INCLUDEd files).
  const entryFileSource = activeFileId === currentProject.entryFile
    ? currentDocument.source
    : getProjectFileSource(currentProject, currentProject.entryFile);
  const sourceTagTitle = useMemo(
    () => parseTagsFromSource(entryFileSource).metadata.title,
    [entryFileSource],
  );
  const resolvedStoryTitle = useMemo(() => resolveMetadata(
    parseTagsFromSource(entryFileSource),
    { title: currentDocument.title, author: currentDocument.author ?? null },
    currentProject.entryFile,
  ).title, [currentDocument.author, currentDocument.title, currentProject.entryFile, entryFileSource]);

  // Name and export name follow the title tag immediately (no editor impact).
  useEffect(() => {
    if (!sourceTagTitle) return;
    setCurrentProject((project) => reconcileProjectNaming(project, sourceTagTitle, { renameEntryFile: false }));
  }, [sourceTagTitle]);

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
    const previousEntryFile = live.entryFile;
    setCurrentProject(next);
    setActiveFileId(next.entryFile);
    setCurrentDocument((document) => ({ ...document, filename: next.entryFile, updatedAt: Date.now() }));
    FileOperations.clearRecoveryDraft(previousEntryFile);
  }, [getLiveProject, sourceTagTitle]);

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
    const previousEntryFile = live.entryFile;
    setCurrentProject(next);
    if (next.entryFile !== previousEntryFile) {
      setActiveFileId(next.entryFile);
      setCurrentDocument((document) => ({ ...document, filename: next.entryFile, updatedAt: Date.now() }));
      FileOperations.clearRecoveryDraft(previousEntryFile);
    }
    void persistProject(next, false);
  }, [getLiveProject, persistProject]);

  const handleRenameManagedProject = useCallback(async (fileName: string, requestedName: string) => {
    const trimmed = requestedName.trim();
    if (!trimmed) {
      throw new Error("Project name cannot be empty.");
    }

    if (fileName === localSaveFileName) {
      const live = getLiveProject();
      const pinned = pinProjectName(live, trimmed);
      let next = reconcileProjectNaming(pinned, "");
      const nextStorageName = getProjectStorageName(next);
      if (FileOperations.getAvailableFileName(nextStorageName, fileName) !== nextStorageName) {
        throw new Error(`${nextStorageName} already exists.`);
      }

      const previousEntryFile = live.entryFile;
      const content = JSON.stringify(next, null, 2);
      await persistSaveContent(nextStorageName, content, {
        title: trimmed,
        author: currentDocument.author,
        htmlExport: currentDocument.htmlExport,
        storyTypeface: currentDocument.storyTypeface,
        previewMode: currentDocument.previewMode,
      });
      setCurrentProject(next);
      if (next.entryFile !== previousEntryFile) {
        setActiveFileId(next.entryFile);
        setCurrentDocument((document) => ({
          ...document,
          filename: next.entryFile,
          title: trimmed,
          updatedAt: Date.now(),
          lastSavedAt: Date.now(),
        }));
        FileOperations.clearRecoveryDraft(previousEntryFile);
      } else {
        setCurrentDocument((document) => ({
          ...document,
          title: trimmed,
          updatedAt: Date.now(),
          lastSavedAt: Date.now(),
        }));
      }
      autosave.markSaved(nextStorageName, content);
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
      if (nextStorageName === fileName) {
        await FileOperations.saveFile(nextStorageName, nextContent, nextSettings);
      } else {
        const renamed = await FileOperations.renameFile(fileName, nextStorageName, {
          content: nextContent,
          settings: nextSettings,
        });
        if (!renamed) {
          throw new Error(`${fileName} could not be renamed. The rename was rolled back.`);
        }
      }
      setRecentFiles(FileOperations.getAllFiles());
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
    setRecentFiles(FileOperations.getAllFiles());
  }, [
    autosave,
    currentDocument.author,
    currentDocument.htmlExport,
    currentDocument.previewMode,
    currentDocument.storyTypeface,
    getLiveProject,
    localSaveFileName,
    persistSaveContent,
    setRecentFiles,
  ]);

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

    const activeSource = editorRef.current?.getValue() ?? currentDocument.source;
    const projectWithLatestActiveFile = withProjectFileSource(currentProject, activeFileId, activeSource);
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
    resetBufferedSource("");
    setCurrentDocument((document) => ({
      ...document,
      filename: normalizedPath,
      source: "",
      updatedAt: Date.now(),
    }));
    compileLive(getProjectCompileInput(nextProject));
    setIsProjectFilesCollapsed(false);
    setIsFilesDrawerOpen(true);
    setMobileTab("code");
    window.setTimeout(() => {
      editorRef.current?.layout();
      editorAutoFocusRef.current = true;
      requestInlineProjectFileRename(normalizedPath);
    }, 0);
  }, [
    activeFileId,
    compileLive,
    currentDocument.source,
    currentProject,
    requestInlineProjectFileRename,
    resetBufferedSource,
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

    const nextSource = getProjectFileSource(nextProject, newFileId);
    setCurrentProject(nextProject);
    setActiveFileId(newFileId);
    setEditorBufferKey((key) => key + 1);
    resetBufferedSource(nextSource);
    setCurrentDocument((document) => ({
      ...document,
      filename: newFileId,
      source: nextSource,
      updatedAt: Date.now(),
    }));
    compileLive(getProjectCompileInput(nextProject));
    setIsProjectFilesCollapsed(false);
    setIsFilesDrawerOpen(true);
    setMobileTab("code");
    window.setTimeout(() => editorRef.current?.layout(), 0);
    await persistProject(nextProject, false);
  }, [
    compileLive,
    getLiveProject,
    persistProject,
    resetBufferedSource,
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
    const nextSource = getProjectFileSource(nextProject, nextActiveFileId);

    setProjectDeleteTarget(null);
    setCurrentProject(nextProject);
    setActiveFileId(nextActiveFileId);
    if (nextActiveFileId !== activeFileId) {
      setEditorBufferKey((key) => key + 1);
    }
    resetBufferedSource(nextSource);
    setCurrentDocument((document) => ({
      ...document,
      filename: nextActiveFileId,
      source: nextSource,
      updatedAt: Date.now(),
    }));
    FileOperations.clearRecoveryDraft(fileId);
    compileLive(getProjectCompileInput(nextProject));
    await persistProject(nextProject, false);
  }, [
    activeFileId,
    compileLive,
    getLiveProject,
    persistProject,
    projectDeleteTarget,
    resetBufferedSource,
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

  const { exportInk, exportJson, exportHtml, isExporting } = useStoryExport({
    getSource: getCurrentSource,
    getCompileInput: () => getProjectCompileInput(getLiveProject()),
    title,
    author: currentDocument.author ?? "",
    filename: currentDocument.filename,
    compileStory: compileNow,
    createSourceBundle: createProjectBundleBlob,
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
  const handleProjectSettingsChange = useCallback(async (updates: {
    title?: string;
    author?: string;
    htmlExport?: InkDocument["htmlExport"];
    storyTypeface?: InkDocument["storyTypeface"];
    previewMode?: PreviewMode;
  }) => {
    const nextDocument = { ...currentDocument, ...updates, updatedAt: Date.now() };
    setCurrentDocument(nextDocument);

    try {
      const project = getLiveProject();
      const settingsFileName = getProjectStorageName(project);
      const settingsContent = JSON.stringify(project, null, 2);
      await persistSaveContent(settingsFileName, settingsContent, {
        title: nextDocument.title,
        author: nextDocument.author,
        htmlExport: nextDocument.htmlExport,
        storyTypeface: nextDocument.storyTypeface,
        previewMode: nextDocument.previewMode,
      });
      autosave.markSaved(settingsFileName, settingsContent);
    } catch (error) {
      toast.error("Could not save story settings", { description: error instanceof Error ? error.message : "Unknown error" });
    }
  }, [
    autosave,
    currentDocument,
    getLiveProject,
    persistSaveContent,
  ]);

  const effectiveStoryTypeface: HtmlExportFont =
    currentDocument.storyTypeface
    ?? currentDocument.htmlExport?.font
    ?? DEFAULT_HTML_EXPORT_APPEARANCE.font;

  const handleStoryTypefaceChange = useCallback((storyTypeface: HtmlExportFont) => {
    void handleProjectSettingsChange({
      storyTypeface,
      htmlExport: currentDocument.htmlExport
        ? { ...currentDocument.htmlExport, font: storyTypeface }
        : undefined,
    });
  }, [currentDocument.htmlExport, handleProjectSettingsChange]);

  const handleWriteTag = useCallback((field: MetadataField, value: string | null) => {
    const current = editorRef.current?.getValue() ?? currentDocument.source;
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
  }, [currentDocument.source, handleSourceChange]);

  const handleSetFileTheme = useCallback((theme: HtmlExportTheme) => {
    handleWriteTag("theme", theme);
  }, [handleWriteTag]);

  const resolvedExportTheme: ThemeName = preferences.previewTheme === "inkpad"
    ? effectiveTheme
    : preferences.previewTheme;
  const resolvedFromSystem = preferences.previewTheme === "inkpad" && preferences.theme === "system";

  const handleJumpToTagLine = useCallback((field: MetadataField) => {
    const source = editorRef.current?.getValue() ?? currentDocument.source;
    const line = findTopLevelTagLine(source, field);
    if (line !== null) {
      setIsSettingsOpen(false);
      requestAnimationFrame(() => {
        editorRef.current?.jumpToLine(line);
        editorRef.current?.focus();
      });
    }
  }, [currentDocument.source]);

  const storyMetadata = resolveMetadata(
    parsedGlobalTags,
    {
      title,
      author: currentDocument.author,
    },
    currentDocument.filename,
  );

  const handleHtmlExport = useCallback(async (request: HtmlExportRequest) => {
    const {
      rememberChoices,
      ...htmlExport
    } = request;
    const result = await exportHtml(htmlExport);
    if (!result.ok) return result;
    if (rememberChoices) {
      await handleProjectSettingsChange({
        htmlExport,
        storyTypeface: htmlExport.font,
      });
    }
    return result;
  }, [exportHtml, handleProjectSettingsChange]);

  const projectSymbolTables = useMemo(() => (
    getSortedProjectFileIds(currentProjectForSave).map((fileId) => ({
      fileId,
      table: buildSymbolTable(getProjectFileSource(currentProjectForSave, fileId), fileId),
    }))
  ), [currentProjectForSave]);
  const inkpadDiagnostics = useMemo(() => {
    const entryTable = projectSymbolTables.find(({ fileId }) => fileId === currentProjectForSave.entryFile)?.table;
    const missingStartDiagnostic = entryTable ? getMissingStartDiagnostic(entryTable) : null;
    return missingStartDiagnostic ? [missingStartDiagnostic] : [];
  }, [currentProjectForSave.entryFile, projectSymbolTables]);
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
  const editorDiagnostics = useMemo<EditorDiagnostic[]>(() => ([
    ...errors.map((error) => adaptCompilerDiagnostic({
      ...error,
      source: "inkjs" as const,
      fileId: error.fileId ?? currentProject.entryFile,
    })),
    ...inkpadDiagnostics,
  ]), [currentProject.entryFile, errors, inkpadDiagnostics]);
  const compileErrors = errors.filter(e => e.type === "error");
  const errorCount = compileErrors.length;
  const warningCount = errors.filter(e => e.type === "warning").length;
  const selectedErrorIndex = selectedCompileError?.projectId === currentProject.id
    ? compileErrors.findIndex((error) => (
      (error.fileId ?? currentProject.entryFile) === selectedCompileError.fileId
      && error.line === selectedCompileError.line
      && error.message === selectedCompileError.message
    ))
    : -1;
  const stepThroughErrors = (direction: 1 | -1) => {
    const nextIndex = selectedErrorIndex === -1
      ? (direction === 1 ? 0 : errorCount - 1)
      : (selectedErrorIndex + direction + errorCount) % errorCount;
    goToCompileError(compileErrors[nextIndex], false);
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

  const projectFileIds = useMemo(() => getSortedProjectFileIds(currentProjectForSave), [currentProjectForSave]);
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
  const errorNavigation = errorCount > 1 ? (
    <div role="group" aria-label="Navigate compile errors" className="flex shrink-0 items-center gap-0.5">
      <span aria-live="polite" className="px-1.5 text-[0.75rem] tabular-nums text-text-emphasis">
        {selectedErrorIndex === -1 ? `${errorCount} errors` : `Error ${selectedErrorIndex + 1} of ${errorCount}`}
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
            value={currentDocument.source}
            onChange={handleSourceChange}
            onEditCommit={commitLiveCompile}
            onControlStateChange={setEditorControlState}
            errors={editorDiagnostics}
            symbols={projectSymbols}
            variables={projectVariables}
            onNavigateToSymbol={handleNavigateToSymbol}
            snippets={snippetLibrary.snippets}
            fileId={activeFileId}
            documentId={`${currentProject.id}:${editorBufferKey}`}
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
      previewMode={currentDocument.previewMode ?? "transcript"}
      previewFontSize={preferences.previewFontSize}
      previewTheme={preferences.previewTheme}
      storyTypeface={effectiveStoryTypeface}
      metadata={storyMetadata}
      sessionKey={storySessionKey}
      hasErrors={compileStatus === "error"}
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
      onErrorClick={handleErrorClick}
    />
  );

  const compactProblemsPane = (
    <ErrorPanel
      errors={editorDiagnostics}
      compileStatus={compileStatus}
      pending={analysisPending}
      onErrorClick={handleErrorClick}
      showHeader={false}
      showCompactStatus={false}
    />
  );

  const mobileProblemsPane = (
    <ErrorPanel
      errors={editorDiagnostics}
      compileStatus={compileStatus}
      pending={analysisPending}
      onErrorClick={handleErrorClick}
      showHeader={false}
    />
  );

  const variablesPane = <VariableInspector variables={variables} pending={analysisPending} compileFailed={compileStatus === "error"} />;
  const compactVariablesPane = <VariableInspector variables={variables} showHeader={false} pending={analysisPending} compileFailed={compileStatus === "error"} />;


  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const hasCommandModifier = event.metaKey || event.ctrlKey;
      if (!hasCommandModifier || event.altKey || event.shiftKey) {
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
      } else if (key === "n") {
        event.preventDefault();
        handleNew();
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
        currentFileName={currentDocument.filename}
        currentSaveFileName={localSaveFileName}
        exportMetadata={storyMetadata}
        savedHtmlExport={currentDocument.htmlExport}
        storyTypeface={effectiveStoryTypeface}
        onOpenRecent={handleOpenRecent}
        onSave={handleSave}
        onDuplicateProject={handleDuplicateProject}
        onManageSaves={() => setIsLocalSavesOpen(true)}
        onTitleChange={handleProjectNameChange}
        onRun={handleRun}
        onOpenSettings={() => setIsSettingsOpen(true)}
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
        saveState={autosave.saveState}
        openStorageDetailsSignal={storageDetailsRequest.signal}
        focusRequestedStorageDetails={storageDetailsRequest.userInitiated}
        saveErrorMessage={saveErrorDetails?.filename === localSaveFileName && saveErrorDetails.projectId === currentProjectForSave.id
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
            currentFileName={currentDocument.filename}
            storyTitle={resolvedStoryTitle}
            author={currentDocument.author}
            previewMode={currentDocument.previewMode ?? "transcript"}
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

        {fileAction !== null && (
          <LazyFileActionDialog
            mode={fileAction.mode}
            initialName={getFileActionInitialName()}
            extension={getFileActionExtension()}
            onOpenChange={(open) => {
              if (!open) {
                setFileAction(null);
              }
            }}
            onConfirm={handleConfirmFileAction}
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
            <span className="text-text-secondary"> from {formatRecoveredAt(recoveredAt)} in {currentDocument.filename}</span>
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
                ? `You have unsaved changes in ${currentDocument.filename}. Save before you ${pendingAction.label}?`
                : `You have unsaved changes in ${currentDocument.filename}.`}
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
        variableCount={analysisPending || compileStatus === "error" ? null : variables.length}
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
