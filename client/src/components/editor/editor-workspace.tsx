import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from "react";
import { flushSync } from "react-dom";
import { APP_SHORTCUTS } from "@/lib/app-shortcuts";
import type { ImperativePanelHandle } from "react-resizable-panels";
import { AlertCircle, AlertTriangle, ArrowLeft, ChevronDown, Columns2, List, Plus, Redo2, RotateCcw, ScrollText, Search, Undo2, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toAriaKeyShortcuts } from "@/lib/keyboard-shortcuts";
import { getSnippetPreview, groupSnippetsByCategory } from "@/features/snippets/ink-snippets";
import { SYNTAX_INSERTS } from "@/features/snippets/syntax-inserts";
import { useSnippetLibrary } from "@/features/snippets/snippet-library-provider";
import type {
  CodeMirrorEditorControlState,
  CodeMirrorEditorHandle,
  CodeMirrorEditorInsertOptions,
} from "@/components/editor/codemirror-editor";
import type { AnalyticsMobileTab, PanelLayout } from "@/lib/analytics";
import type { MobileKeyboardViewport } from "@/hooks/use-mobile-keyboard-viewport";
import { useElementWidth } from "@/hooks/use-element-width";
import { useMediaQuery } from "@/hooks/use-media-query";

export type MobileTab = "code" | "preview";
export type MobileDrawer = "problems" | "variables" | "snippets" | null;
export type FocusedPanel = "code" | "preview" | null;
export type DesktopDockTab = "problems" | "variables";
export type DockMode = "split" | "tabbed";
export type DockSidePanelTab = "variables";
export interface DesktopBottomPanelHandle {
  showTab: (tab: DesktopDockTab) => void;
  focus: () => void;
}

const MOBILE_SNIPPET_TAP_MOVE_THRESHOLD = 12;
// Height of the whole-dock collapsed strip (h-8) — kept in sync with that
// class so the section's inline height never clips or gaps against it.
const DESKTOP_BOTTOM_PANEL_COLLAPSED_HEIGHT = 32;
const DESKTOP_BOTTOM_PANEL_DEFAULT_SIZE = 25;
const DESKTOP_BOTTOM_PANEL_MIN_HEIGHT = 140;
const DESKTOP_BOTTOM_PANEL_MAX_HEIGHT = 520;
const DESKTOP_BOTTOM_PANEL_COLLAPSE_SNAP_HEIGHT = 92;
const DESKTOP_BOTTOM_PANEL_DRAG_THRESHOLD = 28;
const DESKTOP_BOTTOM_PANEL_CLICK_DRAG_TOLERANCE = 4;
const DESKTOP_MAIN_PANEL_MIN_HEIGHT = 220;
const DOCK_MODE_KEY = "inkpad.dock.mode";
// Automatic, reversible responses to a very narrow editor pane. Every pair of
// thresholds is asymmetric (hysteresis) so a pane parked on a boundary cannot
// oscillate.
// "Narrow files mode": the Files sidebar stops taking horizontal space and
// becomes a 44px rail plus an overlay drawer. Measured on the editor pane in
// split view, and on the whole workspace in focused mode (where the editor
// pane is the workspace).
const NARROW_FILES_SPLIT_ENTER_WIDTH = 560;
const NARROW_FILES_SPLIT_EXIT_WIDTH = 600;
const NARROW_FILES_FOCUSED_ENTER_WIDTH = 840;
const NARROW_FILES_FOCUSED_EXIT_WIDTH = 880;
// Below this the split is unusable even with the sidebar down to its rail, so
// fall back to focused "Code | Preview" tabs...
const AUTO_FOCUS_CODE_WIDTH = 340;
// ...but only while the window itself is too small for a usable 50/50 split,
// and restore the split once it comfortably is again.
const AUTO_FOCUS_MAX_WORKSPACE_WIDTH = 840;
const AUTO_RESTORE_SPLIT_WORKSPACE_WIDTH = 880;
const DOCK_TAB_TRIGGER_CLASSES = "relative h-full rounded-none px-4 text-[0.8125rem] after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-text-emphasis data-[state=active]:after:bg-accent-blue";
const DOCK_HIDE_BUTTON_CLASSES = "flex h-7 w-7 shrink-0 items-center justify-center rounded text-text-secondary transition-colors hover:bg-accent hover:text-text-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue motion-reduce:transition-none";
// Same visual language as DOCK_TAB_TRIGGER_CLASSES but for the plain buttons
// in the whole-dock collapsed strip, which have no Radix active state.
const DOCK_COLLAPSED_STRIP_BUTTON_CLASSES = "relative flex h-full items-center rounded-none px-4 text-[0.8125rem] font-medium text-text-secondary transition-colors hover:bg-accent hover:text-text-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue focus-visible:ring-inset motion-reduce:transition-none";

interface DockPaneHeaderProps {
  icon: LucideIcon;
  label: string;
  count: number | string;
  indicatorClassName?: string;
  action?: ReactNode;
}

// Shared header shell for the Problems and Variables panes in the wide
// (>=1100px) dock split, so the two panes are structurally identical. These
// are plain labels, not tabs — the split view shows both panes at once.
function DockPaneHeader({ icon: Icon, label, count, indicatorClassName, action }: DockPaneHeaderProps) {
  return (
    <div className="flex h-10 shrink-0 items-center justify-between border-b border-border-color bg-panel-bg pr-1">
      <div className="flex h-10 items-center gap-2 px-4 text-[0.8125rem] font-medium text-text-emphasis">
        <Icon className={`h-3.5 w-3.5 ${indicatorClassName ?? "text-accent-blue"}`} aria-hidden="true" />
        {label}
        <span className={`tabular-nums ${indicatorClassName ?? "text-text-secondary"}`}>{count}</span>
      </div>
      {action}
    </div>
  );
}

function getFirstPlaceholderRange(text: string): CodeMirrorEditorInsertOptions["selectRange"] {
  const match = /\[[^\]\n]+\]/.exec(text);
  if (!match) return undefined;
  return {
    startOffset: match.index,
    endOffset: match.index + match[0].length,
  };
}

function getSnippetInsert(text: string): CodeMirrorEditorInsertOptions {
  return {
    text,
    selectRange: getFirstPlaceholderRange(text),
  };
}

function clampDesktopBottomPanelHeight(height: number, containerHeight: number) {
  const availableMaxHeight = Math.max(
    DESKTOP_BOTTOM_PANEL_MIN_HEIGHT,
    Math.min(DESKTOP_BOTTOM_PANEL_MAX_HEIGHT, containerHeight - DESKTOP_MAIN_PANEL_MIN_HEIGHT),
  );
  return Math.min(availableMaxHeight, Math.max(DESKTOP_BOTTOM_PANEL_MIN_HEIGHT, height));
}

interface EditorWorkspaceProps {
  isMobile: boolean;
  mobileKeyboardViewport: MobileKeyboardViewport | null;
  mobileTab: MobileTab;
  setMobileTab: Dispatch<SetStateAction<MobileTab>>;
  mobileDrawer: MobileDrawer;
  setMobileDrawer: Dispatch<SetStateAction<MobileDrawer>>;
  focusedPanel: FocusedPanel;
  setFocusedPanel: Dispatch<SetStateAction<FocusedPanel>>;
  editorPane: ReactNode;
  renderPreviewPane: (isProblemsVisible: boolean) => ReactNode;
  mobileCodeTabLabel?: ReactNode;
  mobileCodeTabMenu?: ReactNode;
  problemsPane: ReactNode;
  variablesPane: ReactNode;
  compactProblemsPane: ReactNode;
  compactVariablesPane: ReactNode;
  mobileProblemsPane: ReactNode;
  mobileVariablesPane: ReactNode;
  errorCount: number;
  warningCount: number;
  variableCount: number | null;
  // No longer used to decide whether the variables pane renders — the dock
  // now always shows it and lets the user collapse/expand it in place.
  // Kept so existing callers (and Settings) don't need to change yet.
  showVariablesInspector: boolean;
  onHideSidePanelTab: (tab: DockSidePanelTab) => void;
  onCreateCustomSnippet?: () => void;
  editorRef: RefObject<CodeMirrorEditorHandle>;
  editorControlState: CodeMirrorEditorControlState;
  onToggleFind: () => void;
  desktopBottomPanelRef: RefObject<DesktopBottomPanelHandle>;
  onErrorPanelOpened: () => void;
  onPanelLayoutChanged: (layout: PanelLayout) => void;
  onMobileTabChanged: (tab: AnalyticsMobileTab) => void;
  onCodeTabIntent?: () => void;
  onStepBack: () => void;
  onRestart: () => void;
  canStepBack: boolean;
  hasRuntimeState: boolean;
  /**
   * Reports whether the editor pane is too narrow to give the Files sidebar
   * horizontal space; the page switches the sidebar to rail + drawer.
   */
  setIsFilesNarrowMode: (value: boolean) => void;
  /** True while focus mode was entered *because* the pane got narrow. */
  autoFocusedCodePanel: boolean;
  setAutoFocusedCodePanel: (value: boolean) => void;
}

export function EditorWorkspace({
  isMobile,
  mobileKeyboardViewport,
  mobileTab,
  setMobileTab,
  mobileDrawer,
  setMobileDrawer,
  focusedPanel,
  setFocusedPanel,
  editorPane,
  renderPreviewPane,
  mobileCodeTabLabel,
  mobileCodeTabMenu,
  problemsPane,
  variablesPane,
  compactProblemsPane,
  compactVariablesPane,
  mobileProblemsPane,
  mobileVariablesPane,
  errorCount,
  warningCount,
  variableCount,
  showVariablesInspector,
  onHideSidePanelTab,
  onCreateCustomSnippet,
  editorRef,
  editorControlState,
  onToggleFind,
  desktopBottomPanelRef,
  onErrorPanelOpened,
  onPanelLayoutChanged,
  onMobileTabChanged,
  onCodeTabIntent,
  onStepBack,
  onRestart,
  canStepBack,
  hasRuntimeState,
  setIsFilesNarrowMode,
  autoFocusedCodePanel,
  setAutoFocusedCodePanel,
}: EditorWorkspaceProps) {
  const { snippets } = useSnippetLibrary();
  const snippetsByCategory = useMemo(() => groupSnippetsByCategory(snippets), [snippets]);
  const editorPanelRef = useRef<ImperativePanelHandle>(null);
  const previewPanelRef = useRef<ImperativePanelHandle>(null);
  const desktopWorkspaceRef = useRef<HTMLDivElement>(null);
  const bottomPanelDragRef = useRef<{
    pointerId: number | null;
    startY: number;
    startHeight: number;
    startCollapsed: boolean;
    hasDragged: boolean;
  } | null>(null);
  const bottomPanelCleanupRef = useRef<(() => void) | null>(null);
  const suppressBottomPanelHandleClickRef = useRef(false);
  const hasInitializedDesktopBottomPanelHeightRef = useRef(false);
  const pointerActivationHandledRef = useRef(false);
  const restoreFindAfterFocusRef = useRef(false);
  const tapGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  // Incremented each time split view is restored, forcing a clean PanelGroup mount.
  const [splitKey, setSplitKey] = useState(0);
  const [expandedSnippetId, setExpandedSnippetId] = useState<string | null>(null);
  const [desktopBottomPanelHeight, setDesktopBottomPanelHeight] = useState(280);
  const [isDesktopBottomPanelCollapsed, setIsDesktopBottomPanelCollapsed] = useState(false);
  // Which pane is active in the tabbed dock layout (always used below 1100px,
  // and above it whenever dockMode is "tabbed").
  const [dockTab, setDockTab] = useState<DesktopDockTab>("problems");
  // Whether the wide (>=1100px) dock shows Problems and Variables side by
  // side or as tabs. Only matters at that width — below it the dock is
  // always tabbed. Persisted so a reload keeps the user's choice.
  const [dockMode, setDockMode] = useState<DockMode>(() => {
    try {
      return window.localStorage.getItem(DOCK_MODE_KEY) === "tabbed" ? "tabbed" : "split";
    } catch {
      return "split";
    }
  });
  const desktopDockRef = useRef<HTMLElement>(null);
  const isWideDock = useMediaQuery("(min-width: 1100px)");
  const isProblemsVisible = isMobile
    ? mobileDrawer === "problems"
    : !isDesktopBottomPanelCollapsed && (dockTab === "problems" || (isWideDock && dockMode === "split"));
  const previewPane = renderPreviewPane(isProblemsVisible);
  const problemCount = errorCount + warningCount;
  const problemIndicatorClass = errorCount > 0
    ? "text-[color:var(--diagnostic-error)]"
    : warningCount > 0 ? "text-[color:var(--diagnostic-warning)]" : undefined;
  const ProblemsIcon = warningCount > 0 && errorCount === 0 ? AlertTriangle : AlertCircle;
  const variableCountLabel = variableCount ?? "—";

  useEffect(() => {
    try {
      window.localStorage.setItem(DOCK_MODE_KEY, dockMode);
    } catch {
      // Ignore storage errors (private browsing, quota, disabled storage, etc).
    }
  }, [dockMode]);

  const handleResetSplit = useCallback(() => {
    editorPanelRef.current?.resize(50);
    previewPanelRef.current?.resize(50);
  }, []);

  const handleRestoreSplit = useCallback(() => {
    setSplitKey(k => k + 1);
    setFocusedPanel(null);
    setAutoFocusedCodePanel(false);
    onPanelLayoutChanged("split");
  }, [onPanelLayoutChanged, setAutoFocusedCodePanel, setFocusedPanel]);

  const getDesktopWorkspaceHeight = useCallback(() => {
    return desktopWorkspaceRef.current?.clientHeight ?? 900;
  }, []);

  const updateBottomPanelDrag = useCallback((clientY: number) => {
    const drag = bottomPanelDragRef.current;
    if (!drag) return;

    const deltaUp = drag.startY - clientY;
    if (Math.abs(deltaUp) > DESKTOP_BOTTOM_PANEL_CLICK_DRAG_TOLERANCE) {
      drag.hasDragged = true;
      suppressBottomPanelHandleClickRef.current = true;
    }

    if (drag.startCollapsed) {
      if (deltaUp <= DESKTOP_BOTTOM_PANEL_DRAG_THRESHOLD) return;

      setIsDesktopBottomPanelCollapsed(false);
      setDesktopBottomPanelHeight(clampDesktopBottomPanelHeight(
        DESKTOP_BOTTOM_PANEL_MIN_HEIGHT + deltaUp - DESKTOP_BOTTOM_PANEL_DRAG_THRESHOLD,
        getDesktopWorkspaceHeight(),
      ));
      return;
    }

    const nextHeight = drag.startHeight + deltaUp;
    if (nextHeight <= DESKTOP_BOTTOM_PANEL_COLLAPSE_SNAP_HEIGHT) {
      setIsDesktopBottomPanelCollapsed(true);
      return;
    }

    setIsDesktopBottomPanelCollapsed(false);
    setDesktopBottomPanelHeight(clampDesktopBottomPanelHeight(nextHeight, getDesktopWorkspaceHeight()));
  }, [getDesktopWorkspaceHeight]);

  const finishBottomPanelDrag = useCallback(() => {
    const drag = bottomPanelDragRef.current;
    bottomPanelDragRef.current = null;
    bottomPanelCleanupRef.current?.();
    bottomPanelCleanupRef.current = null;

    if (drag?.hasDragged) {
      window.setTimeout(() => {
        suppressBottomPanelHandleClickRef.current = false;
      }, 0);
    }
  }, []);

  const beginBottomPanelDrag = useCallback((startY: number, pointerId: number | null) => {
    bottomPanelCleanupRef.current?.();
    bottomPanelDragRef.current = {
      pointerId,
      startY,
      startHeight: isDesktopBottomPanelCollapsed
        ? DESKTOP_BOTTOM_PANEL_COLLAPSED_HEIGHT
        : desktopBottomPanelHeight,
      startCollapsed: isDesktopBottomPanelCollapsed,
      hasDragged: false,
    };
  }, [desktopBottomPanelHeight, isDesktopBottomPanelCollapsed]);

  const handleBottomPanelPointerDown = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    beginBottomPanelDrag(event.clientY, event.pointerId);
    event.currentTarget.setPointerCapture(event.pointerId);

    const handleWindowPointerMove = (moveEvent: PointerEvent) => {
      const drag = bottomPanelDragRef.current;
      if (!drag || drag.pointerId !== moveEvent.pointerId) return;
      updateBottomPanelDrag(moveEvent.clientY);
    };
    const handleWindowPointerEnd = (endEvent: PointerEvent) => {
      const drag = bottomPanelDragRef.current;
      if (!drag || drag.pointerId !== endEvent.pointerId) return;
      finishBottomPanelDrag();
    };

    window.addEventListener("pointermove", handleWindowPointerMove);
    window.addEventListener("pointerup", handleWindowPointerEnd);
    window.addEventListener("pointercancel", handleWindowPointerEnd);
    bottomPanelCleanupRef.current = () => {
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerEnd);
      window.removeEventListener("pointercancel", handleWindowPointerEnd);
    };
  }, [beginBottomPanelDrag, finishBottomPanelDrag, updateBottomPanelDrag]);

  const handleBottomPanelPointerMove = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = bottomPanelDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    updateBottomPanelDrag(event.clientY);
  }, [updateBottomPanelDrag]);

  const handleBottomPanelPointerEnd = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = bottomPanelDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    finishBottomPanelDrag();
  }, [finishBottomPanelDrag]);

  const handleBottomPanelMouseDown = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || bottomPanelDragRef.current) return;

    beginBottomPanelDrag(event.clientY, null);
    const handleWindowMouseMove = (moveEvent: MouseEvent) => {
      updateBottomPanelDrag(moveEvent.clientY);
    };
    const handleWindowMouseEnd = () => {
      finishBottomPanelDrag();
    };

    window.addEventListener("mousemove", handleWindowMouseMove);
    window.addEventListener("mouseup", handleWindowMouseEnd);
    bottomPanelCleanupRef.current = () => {
      window.removeEventListener("mousemove", handleWindowMouseMove);
      window.removeEventListener("mouseup", handleWindowMouseEnd);
    };
  }, [beginBottomPanelDrag, finishBottomPanelDrag, updateBottomPanelDrag]);

  const handleBottomPanelHandleClick = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    if (suppressBottomPanelHandleClickRef.current) {
      event.preventDefault();
      suppressBottomPanelHandleClickRef.current = false;
      return;
    }

    setIsDesktopBottomPanelCollapsed(collapsed => !collapsed);
  }, []);

  // Expands the whole-dock collapsed strip to a specific tab. The tab choice
  // only visibly matters in the tabbed layout — in split mode both panes are
  // already showing.
  const handleExpandDesktopBottomPanelToTab = useCallback((tab: DesktopDockTab) => {
    setIsDesktopBottomPanelCollapsed(false);
    setDockTab(tab);
  }, []);
  useImperativeHandle(desktopBottomPanelRef, () => ({
    showTab: handleExpandDesktopBottomPanelToTab,
    focus: () => desktopDockRef.current?.focus({ preventScroll: true }),
  }), [handleExpandDesktopBottomPanelToTab]);

  // Closes one pane of the wide split view, switching the dock to tabbed
  // mode with the other pane active.
  const handleDockPaneClose = useCallback((pane: DesktopDockTab) => {
    setDockMode("tabbed");
    setDockTab(pane === "problems" ? "variables" : "problems");
  }, []);

  const handleFocusPanelChange = useCallback((panel: Exclude<FocusedPanel, null>) => {
    restoreFindAfterFocusRef.current = panel === "code" && editorControlState.isFindVisible;
    setFocusedPanel(panel);
    setMobileTab(panel);
    // Picking a panel by hand takes the layout out of automatic control; the
    // auto path re-sets this flag immediately afterwards.
    setAutoFocusedCodePanel(false);
    onPanelLayoutChanged(panel === "code" ? "editor_focus" : "preview_focus");
  }, [editorControlState.isFindVisible, onPanelLayoutChanged, setAutoFocusedCodePanel, setFocusedPanel, setMobileTab]);

  // ---- Automatic responses to a very narrow editor pane (desktop) ----
  // The observed element is the whole editor ResizablePanel (Files sidebar
  // included) so the sidebar's own presentation cannot change the measurement
  // and feed back into these rules. The drawer is an overlay for the same
  // reason.
  const { ref: editorPaneMeasureRef, width: editorPaneWidth } = useElementWidth<HTMLDivElement>();
  const [workspaceWidth, setWorkspaceWidth] = useState<number | null>(null);

  useEffect(() => {
    const element = desktopWorkspaceRef.current;
    if (isMobile || !element || typeof ResizeObserver === "undefined") return;

    setWorkspaceWidth(element.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWorkspaceWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [isMobile]);

  // a. Narrow files mode: the sidebar gives up its column and becomes a rail
  //    with an overlay drawer. Nothing here touches the user's inline
  //    collapsed/width preference.
  useEffect(() => {
    if (isMobile) {
      setIsFilesNarrowMode(false);
      return;
    }

    const isSplit = focusedPanel === null;
    const measured = isSplit ? editorPaneWidth : workspaceWidth;
    if (measured === null) return;

    const enterWidth = isSplit ? NARROW_FILES_SPLIT_ENTER_WIDTH : NARROW_FILES_FOCUSED_ENTER_WIDTH;
    const exitWidth = isSplit ? NARROW_FILES_SPLIT_EXIT_WIDTH : NARROW_FILES_FOCUSED_EXIT_WIDTH;

    if (measured < enterWidth) {
      setIsFilesNarrowMode(true);
    } else if (measured >= exitWidth) {
      setIsFilesNarrowMode(false);
    }
  }, [editorPaneWidth, focusedPanel, isMobile, setIsFilesNarrowMode, workspaceWidth]);

  // b. With the sidebar already down to its 44px rail and the pane still
  //    unusable, fall back to focused code mode. Gated on the workspace being
  //    too narrow for a usable 50/50 split as well, so a deliberate drag in a
  //    wide window is left alone (and cannot fight the restore rule below).
  useEffect(() => {
    if (isMobile || focusedPanel !== null || editorPaneWidth === null || workspaceWidth === null) return;
    if (editorPaneWidth >= AUTO_FOCUS_CODE_WIDTH) return;
    if (workspaceWidth >= AUTO_FOCUS_MAX_WORKSPACE_WIDTH) return;

    handleFocusPanelChange("code");
    setAutoFocusedCodePanel(true);
  }, [
    editorPaneWidth,
    focusedPanel,
    handleFocusPanelChange,
    isMobile,
    setAutoFocusedCodePanel,
    workspaceWidth,
  ]);

  // ...and back to the split as soon as both halves would be usable again.
  useEffect(() => {
    if (isMobile || !autoFocusedCodePanel || focusedPanel === null || workspaceWidth === null) return;
    if (workspaceWidth < AUTO_RESTORE_SPLIT_WORKSPACE_WIDTH) return;

    handleRestoreSplit();
  }, [autoFocusedCodePanel, focusedPanel, handleRestoreSplit, isMobile, workspaceWidth]);

  const handleMobilePrimaryTabChange = useCallback((value: string) => {
    const nextTab = value as MobileTab;
    setMobileTab(nextTab);
    onMobileTabChanged(nextTab === "code" ? "editor" : "preview");
  }, [onMobileTabChanged, setMobileTab]);

  const handleMobileDrawerToggle = useCallback((nextDrawer: Exclude<MobileDrawer, null>) => {
    setMobileDrawer((drawer) => {
      const shouldOpen = drawer !== nextDrawer;
      if (shouldOpen) {
        onMobileTabChanged(nextDrawer === "problems" ? "errors" : "variables");
        if (nextDrawer === "problems") {
          onErrorPanelOpened();
        }
        return nextDrawer;
      }

      return null;
    });
  }, [onErrorPanelOpened, onMobileTabChanged, setMobileDrawer]);

  const markPointerActivationHandled = useCallback(() => {
    pointerActivationHandledRef.current = true;
    window.setTimeout(() => {
      pointerActivationHandledRef.current = false;
    }, 500);
  }, []);

  const insertAtCursor = useCallback((
    insert: CodeMirrorEditorInsertOptions,
    closeDrawer = false,
  ) => {
    editorRef.current?.insertTextAtCursor(insert);
    if (closeDrawer) {
      flushSync(() => {
        setMobileTab("code");
        setMobileDrawer(null);
      });
      editorRef.current?.focus();
      return;
    }
    setMobileTab("code");
  }, [editorRef, setMobileDrawer, setMobileTab]);

  const handleInsertClick = useCallback((
    event: React.MouseEvent<HTMLElement>,
    insert: CodeMirrorEditorInsertOptions,
    closeDrawer = false,
  ) => {
    if (pointerActivationHandledRef.current) {
      event.preventDefault();
      return;
    }
    insertAtCursor(insert, closeDrawer);
  }, [insertAtCursor]);

  const handleInsertKeyDown = useCallback((
    event: React.KeyboardEvent<HTMLElement>,
    insert: CodeMirrorEditorInsertOptions,
    closeDrawer = false,
  ) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    markPointerActivationHandled();
    insertAtCursor(insert, closeDrawer);
  }, [insertAtCursor, markPointerActivationHandled]);

  // Accessory-bar commands (undo/redo/find while the keyboard is open) run on
  // pointerdown with preventDefault so focus never leaves the editor and the
  // iOS keyboard stays up.
  const handleAccessoryCommandPointerDown = useCallback((
    event: React.PointerEvent<HTMLElement>,
    command: () => void,
  ) => {
    event.preventDefault();
    markPointerActivationHandled();
    command();
  }, [markPointerActivationHandled]);

  const handleAccessoryCommandClick = useCallback((
    event: React.MouseEvent<HTMLElement>,
    command: () => void,
  ) => {
    if (pointerActivationHandledRef.current) {
      event.preventDefault();
      return;
    }
    command();
  }, []);

  const handleAccessoryCommandKeyDown = useCallback((
    event: React.KeyboardEvent<HTMLElement>,
    command: () => void,
  ) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    markPointerActivationHandled();
    command();
  }, [markPointerActivationHandled]);

  // Deliberately dismisses the keyboard: reviewing problems is a read task,
  // and the drawer needs the vertical space the keyboard is occupying.
  const handleProblemsChipClick = useCallback(() => {
    editorRef.current?.blur();
    handleMobileDrawerToggle("problems");
  }, [editorRef, handleMobileDrawerToggle]);

  // Shared tap-vs-drag gesture guard. Buttons that live inside a
  // horizontally- or vertically-scrollable region can't fire their action on
  // pointerdown, or the very touch that starts a scroll drag triggers them.
  // Instead we track movement and only commit the action on pointerup if the
  // finger never travelled past the threshold; a real drag is left alone so
  // native scrolling still works.
  const handleTapPointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse") return;

    event.stopPropagation();
    tapGestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  }, []);

  const handleTapPointerMove = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const gesture = tapGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId || gesture.moved) return;

    if (
      Math.abs(event.clientX - gesture.startX) > MOBILE_SNIPPET_TAP_MOVE_THRESHOLD
      || Math.abs(event.clientY - gesture.startY) > MOBILE_SNIPPET_TAP_MOVE_THRESHOLD
    ) {
      gesture.moved = true;
    }
  }, []);

  const handleTapPointerUp = useCallback((
    event: React.PointerEvent<HTMLElement>,
    onTap: () => void,
  ) => {
    if (event.pointerType === "mouse") return;

    const gesture = tapGestureRef.current;
    tapGestureRef.current = null;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (gesture.moved) {
      markPointerActivationHandled();
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    markPointerActivationHandled();
    onTap();
  }, [markPointerActivationHandled]);

  const handleTapPointerCancel = useCallback(() => {
    tapGestureRef.current = null;
  }, []);

  // Opening the drawer dismisses the keyboard: browsing snippets is a read
  // task, and the drawer needs the vertical space the keyboard is occupying.
  // The keyboard comes back on its own when a snippet is actually inserted
  // (insertAtCursor refocuses the editor).
  const toggleSnippetsDrawer = useCallback(() => {
    setMobileDrawer((drawer) => {
      if (drawer === "snippets") return null;
      editorRef.current?.blur();
      return "snippets";
    });
  }, [editorRef, setMobileDrawer]);

  const handleSnippetsTogglePointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault();
    markPointerActivationHandled();
    toggleSnippetsDrawer();
  }, [markPointerActivationHandled, toggleSnippetsDrawer]);

  const handleSnippetsToggleClick = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (pointerActivationHandledRef.current) {
      event.preventDefault();
      return;
    }
    toggleSnippetsDrawer();
  }, [toggleSnippetsDrawer]);

  const handleSnippetsToggleKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    markPointerActivationHandled();
    toggleSnippetsDrawer();
  }, [markPointerActivationHandled, toggleSnippetsDrawer]);

  const drawerTitle = mobileDrawer === "variables"
    ? "Variables"
    : mobileDrawer === "snippets"
      ? "Snippets"
      : "Problems";

  const drawerDescription = mobileDrawer === "variables"
    ? "Inspect variables in the current story."
    : mobileDrawer === "snippets"
      ? "Insert reusable Ink structures at the editor cursor."
      : "Review compiler errors and warnings.";
  const isMobileSearchMode = isMobile && mobileTab === "code" && editorControlState.isFindVisible;

  // While typing, chrome collapses to a single accessory row: tabs and the
  // Problems/Variables bar hide, and undo/redo/find fold into the insert bar.
  const isMobileKeyboardOpen = mobileKeyboardViewport !== null;
  const mobileViewportHeight = mobileKeyboardViewport?.height;

  // The drawer is portalled outside the workspace and needs its own offset.
  const mobileDrawerStyle: CSSProperties | undefined = mobileKeyboardViewport
    ? {
        bottom: mobileKeyboardViewport.bottomInset,
        maxHeight: `min(72vh, calc(${mobileKeyboardViewport.height}px - 1rem))`,
      }
    : undefined;

  useLayoutEffect(() => {
    if (isMobile && mobileTab === "code") {
      editorRef.current?.layout({ revealCursor: isMobileKeyboardOpen });
    }
  }, [editorRef, isMobile, isMobileKeyboardOpen, mobileTab, mobileViewportHeight]);

  // Trigger editor layout whenever the code tab becomes visible (mobile or desktop focus mode).
  useEffect(() => {
    if (mobileTab !== "code") return;
    const timer = window.setTimeout(() => {
      editorRef.current?.layout();
      if (restoreFindAfterFocusRef.current) {
        restoreFindAfterFocusRef.current = false;
        editorRef.current?.openFind();
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [editorRef, mobileDrawer, mobileTab, focusedPanel]);

  useEffect(() => {
    if (!isMobileSearchMode) return;

    setMobileDrawer(null);
    const timer = window.setTimeout(() => editorRef.current?.layout(), 0);
    return () => window.clearTimeout(timer);
  }, [editorRef, isMobileSearchMode, setMobileDrawer]);

  // Always reopen the snippet list collapsed.
  useEffect(() => {
    if (mobileDrawer !== "snippets") setExpandedSnippetId(null);
  }, [mobileDrawer]);

  useEffect(() => () => {
    bottomPanelCleanupRef.current?.();
  }, []);

  useEffect(() => {
    if (isMobile) return;

    const clampBottomPanelForViewport = () => {
      const workspaceHeight = getDesktopWorkspaceHeight();
      setDesktopBottomPanelHeight((height) => {
        if (!hasInitializedDesktopBottomPanelHeightRef.current) {
          hasInitializedDesktopBottomPanelHeightRef.current = true;
          return clampDesktopBottomPanelHeight(workspaceHeight * (DESKTOP_BOTTOM_PANEL_DEFAULT_SIZE / 100), workspaceHeight);
        }

        return clampDesktopBottomPanelHeight(height, workspaceHeight);
      });
    };

    clampBottomPanelForViewport();
    window.addEventListener("resize", clampBottomPanelForViewport);
    return () => window.removeEventListener("resize", clampBottomPanelForViewport);
  }, [getDesktopWorkspaceHeight, isMobile]);

  // Re-measure after the chrome rows mount/unmount around the keyboard.
  useEffect(() => {
    const timer = window.setTimeout(() => editorRef.current?.layout(), 0);
    return () => window.clearTimeout(timer);
  }, [editorRef, isMobileKeyboardOpen]);

  // Desktop and tablet keep the inspector dock independent from primary-pane focus.
  if (!isMobile) {
    return (
      <div ref={desktopWorkspaceRef} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1">
          {focusedPanel === null ? (
            <ResizablePanelGroup key={splitKey} direction="horizontal" className="h-full">
              <ResizablePanel
                ref={editorPanelRef}
                collapsible
                defaultSize={50}
                minSize={20}
                onCollapse={() => handleFocusPanelChange("preview")}
              >
                <div ref={editorPaneMeasureRef} className="h-full min-h-0">
                  {editorPane}
                </div>
              </ResizablePanel>
              <ResizableHandle className="w-1 bg-border-color transition-colors hover:bg-accent-blue" onDoubleClick={handleResetSplit} />
              <ResizablePanel
                ref={previewPanelRef}
                collapsible
                defaultSize={50}
                minSize={20}
                onCollapse={() => handleFocusPanelChange("code")}
              >
                {previewPane}
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            <div className="flex h-full min-h-0 flex-col">
              <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border-color bg-panel-bg px-2 sm:px-3">
                <div className="flex h-full min-w-0 items-stretch" aria-label="Focused workspace panel">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => handleFocusPanelChange("code")}
                    aria-pressed={focusedPanel === "code"}
                    className="relative h-full min-w-0 max-w-[18rem] rounded-none px-3 text-[0.8125rem] font-medium text-text-secondary hover:bg-accent hover:text-text-emphasis aria-pressed:text-text-emphasis after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-transparent aria-pressed:after:bg-accent-blue"
                  >
                    <span className="min-w-0 truncate">
                      {mobileCodeTabLabel ?? "Code"}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => handleFocusPanelChange("preview")}
                    aria-pressed={focusedPanel === "preview"}
                    className="relative h-full rounded-none px-3 text-[0.8125rem] font-medium text-text-secondary hover:bg-accent hover:text-text-emphasis aria-pressed:text-text-emphasis after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-transparent aria-pressed:after:bg-accent-blue"
                  >
                    Preview
                  </Button>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  {focusedPanel === "code" ? (
                    <>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button type="button" variant="ghost" onClick={() => editorRef.current?.undo()} disabled={!editorControlState.canUndo} aria-label="Undo" aria-keyshortcuts={toAriaKeyShortcuts(APP_SHORTCUTS.undo.keys)} className="h-9 w-9 p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis disabled:opacity-30">
                            <Undo2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" shortcut={APP_SHORTCUTS.undo.keys}>Undo</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button type="button" variant="ghost" onClick={() => editorRef.current?.redo()} disabled={!editorControlState.canRedo} aria-label="Redo" aria-keyshortcuts={toAriaKeyShortcuts(APP_SHORTCUTS.redo.keys)} className="h-9 w-9 p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis disabled:opacity-30">
                            <Redo2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" shortcut={APP_SHORTCUTS.redo.keys}>Redo</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button type="button" variant="ghost" onClick={onToggleFind} aria-label={editorControlState.isFindVisible ? "Close find and replace" : "Find and replace"} aria-pressed={editorControlState.isFindVisible} aria-keyshortcuts={toAriaKeyShortcuts(APP_SHORTCUTS.find.keys)} className="h-9 w-9 p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis aria-pressed:bg-accent aria-pressed:text-accent-blue">
                            <Search className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" shortcut={APP_SHORTCUTS.find.keys}>
                          {editorControlState.isFindVisible ? "Close find and replace" : "Find and replace"}
                        </TooltipContent>
                      </Tooltip>
                    </>
                  ) : (
                    <>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button type="button" variant="ghost" onClick={onStepBack} disabled={!canStepBack || !hasRuntimeState} aria-label="Back to previous choice" className="h-9 w-9 p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis disabled:opacity-30">
                            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">Back to previous choice</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button type="button" variant="ghost" onClick={onRestart} disabled={!hasRuntimeState} aria-label="Restart story from beginning" className="h-9 w-9 p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis disabled:opacity-30">
                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">Restart story</TooltipContent>
                      </Tooltip>
                    </>
                  )}
                  <div className="mx-1 h-4 w-px bg-border-color" aria-hidden="true" />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={handleRestoreSplit}
                        className="h-9 w-9 p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis"
                        aria-label="Restore split view"
                      >
                        <Columns2 className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">Restore split view</TooltipContent>
                  </Tooltip>
                </div>
              </div>
              <div className="min-h-0 flex-1">
                {focusedPanel === "code" ? editorPane : previewPane}
              </div>
            </div>
          )}
        </div>
        <section
          ref={desktopDockRef}
          tabIndex={-1}
          aria-label="Problems and inspectors dock"
          className="relative shrink-0 overflow-hidden border-t border-border-color bg-panel-bg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none"
          data-collapsed={isDesktopBottomPanelCollapsed}
          style={{
            height: isDesktopBottomPanelCollapsed
              ? DESKTOP_BOTTOM_PANEL_COLLAPSED_HEIGHT
              : desktopBottomPanelHeight,
          }}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onPointerDown={handleBottomPanelPointerDown}
                onPointerMove={handleBottomPanelPointerMove}
                onPointerUp={handleBottomPanelPointerEnd}
                onPointerCancel={handleBottomPanelPointerEnd}
                onMouseDown={handleBottomPanelMouseDown}
                onClick={handleBottomPanelHandleClick}
                aria-label={isDesktopBottomPanelCollapsed ? "Inspector divider: drag or click to show details" : "Inspector divider: drag to resize or click to hide details"}
                aria-expanded={!isDesktopBottomPanelCollapsed}
                className="group absolute inset-x-0 -top-1.5 z-20 flex h-3 touch-none cursor-row-resize items-center justify-center bg-transparent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-panel-bg"
              >
                <span className="h-px w-full bg-border-color transition-all group-hover:h-0.5 group-hover:bg-accent-blue group-focus-visible:h-0.5 group-focus-visible:bg-accent-blue motion-reduce:transition-none" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top">
              {isDesktopBottomPanelCollapsed ? "Drag or click to show details" : "Drag to resize; click to hide details"}
            </TooltipContent>
          </Tooltip>
          {isDesktopBottomPanelCollapsed ? (
            <div className="flex h-8 items-stretch">
              <button
                type="button"
                onClick={() => handleExpandDesktopBottomPanelToTab("problems")}
                className={DOCK_COLLAPSED_STRIP_BUTTON_CLASSES}
              >
                <ProblemsIcon className={`mr-2 h-3.5 w-3.5 ${problemIndicatorClass ?? "text-accent-blue"}`} aria-hidden="true" />
                Problems
                <span className={`ml-2 tabular-nums ${problemIndicatorClass ?? "text-text-secondary"}`}>{problemCount}</span>
              </button>
              <button
                type="button"
                onClick={() => handleExpandDesktopBottomPanelToTab("variables")}
                className={DOCK_COLLAPSED_STRIP_BUTTON_CLASSES}
              >
                <List className="mr-2 h-3.5 w-3.5 text-accent-blue" aria-hidden="true" />
                Variables
                <span className="ml-2 tabular-nums text-text-secondary">{variableCountLabel}</span>
              </button>
            </div>
          ) : (
            <>
              {dockMode === "split" && (
                <div className="hidden h-full min-[1100px]:block">
                  <ResizablePanelGroup direction="horizontal" className="h-full">
                    <ResizablePanel
                      defaultSize={70}
                      minSize={12}
                      collapsible
                      collapsedSize={0}
                      onCollapse={() => handleDockPaneClose("problems")}
                    >
                      <div className="flex h-full flex-col">
                        <DockPaneHeader
                          icon={ProblemsIcon}
                          label="Problems"
                          count={problemCount}
                          indicatorClassName={problemIndicatorClass}
                        />
                        <div className="min-h-0 flex-1">
                          {compactProblemsPane}
                        </div>
                      </div>
                    </ResizablePanel>
                    <ResizableHandle className="w-1 bg-border-color transition-colors hover:bg-accent-blue" />
                    <ResizablePanel
                      defaultSize={30}
                      minSize={12}
                      collapsible
                      collapsedSize={0}
                      onCollapse={() => handleDockPaneClose("variables")}
                    >
                      <div className="flex h-full flex-col">
                        <DockPaneHeader
                          icon={List}
                          label="Variables"
                          count={variableCountLabel}
                        />
                        <div className="min-h-0 flex-1">
                          {compactVariablesPane}
                        </div>
                      </div>
                    </ResizablePanel>
                  </ResizablePanelGroup>
                </div>
              )}
              <Tabs
                value={dockTab}
                onValueChange={(value) => setDockTab(value as DesktopDockTab)}
                className={`flex h-full min-h-0 flex-col ${dockMode === "split" ? "min-[1100px]:hidden" : ""}`}
              >
                <TabsList className="flex h-10 w-full shrink-0 justify-start rounded-none border-b border-border-color bg-panel-bg p-0 text-text-secondary">
                  <TabsTrigger value="problems" className={DOCK_TAB_TRIGGER_CLASSES}>
                    <ProblemsIcon className={`mr-2 h-3.5 w-3.5 ${problemIndicatorClass ?? "text-accent-blue"}`} aria-hidden="true" />
                    Problems
                    <span className={`ml-2 tabular-nums ${problemIndicatorClass ?? "text-text-secondary"}`}>{problemCount}</span>
                  </TabsTrigger>
                  <TabsTrigger value="variables" className={DOCK_TAB_TRIGGER_CLASSES}>
                    <List className="mr-2 h-3.5 w-3.5 text-accent-blue" />
                    Variables
                    <span className="ml-2 tabular-nums text-text-secondary">{variableCountLabel}</span>
                  </TabsTrigger>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setDockMode("split")}
                        className={`hidden min-[1100px]:flex ml-auto mr-1 self-center ${DOCK_HIDE_BUTTON_CLASSES}`}
                        aria-label="Show side by side"
                      >
                        <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">Show side by side</TooltipContent>
                  </Tooltip>
                </TabsList>
                <TabsContent value="problems" className="m-0 min-h-0 flex-1">
                  {compactProblemsPane}
                </TabsContent>
                <TabsContent value="variables" className="m-0 min-h-0 flex-1">
                  {compactVariablesPane}
                </TabsContent>
              </Tabs>
            </>
          )}
        </section>
      </div>
    );
  }

  // Phone layout keeps the compact tabs, bottom actions, and modal inspectors.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Tabs
        value={mobileTab}
        onValueChange={handleMobilePrimaryTabChange}
        className="flex min-h-0 flex-1 flex-col"
      >
        {!isMobileSearchMode && !isMobileKeyboardOpen && (
          <div className="relative flex h-10 w-full shrink-0 items-stretch border-b border-border-color bg-panel-bg text-text-secondary">
            <TabsList className="grid h-full min-w-0 flex-1 grid-cols-2 rounded-none bg-transparent p-0">
              {mobileCodeTabMenu ? (
                <TabsTrigger
                  value="code"
                  onPointerEnter={onCodeTabIntent}
                  onFocus={onCodeTabIntent}
                  className="relative h-full w-full min-w-0 justify-start rounded-none pl-3 pr-11 text-left text-[0.8125rem] font-medium after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-text-emphasis data-[state=active]:after:bg-accent-blue"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {mobileCodeTabLabel ?? "Code"}
                  </span>
                </TabsTrigger>
              ) : (
                <TabsTrigger
                  value="code"
                  onPointerEnter={onCodeTabIntent}
                  onFocus={onCodeTabIntent}
                  className="relative h-full min-w-0 rounded-none text-[0.8125rem] font-medium after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-text-emphasis data-[state=active]:after:bg-accent-blue"
                >
                  Code
                </TabsTrigger>
              )}
              <TabsTrigger value="preview" className="relative h-full min-w-0 rounded-none text-[0.8125rem] font-medium after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-text-emphasis data-[state=active]:after:bg-accent-blue">
                Preview
              </TabsTrigger>
            </TabsList>
            {mobileCodeTabMenu && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Open file menu"
                    className="absolute inset-y-1 right-1/2 z-10 flex w-12 translate-x-1/2 items-center justify-center rounded-md text-text-secondary/50 transition-colors hover:bg-accent/45 hover:text-text-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-blue"
                  >
                    <ChevronDown aria-hidden="true" className="h-3 w-3 stroke-[1.75]" />
                  </button>
                </DropdownMenuTrigger>
                {mobileCodeTabMenu}
              </DropdownMenu>
            )}
          </div>
        )}
        <TabsContent value="code" forceMount className="m-0 min-h-0 flex-1 data-[state=inactive]:hidden">
          <div className="h-full min-h-0">{editorPane}</div>
        </TabsContent>
        <TabsContent value="preview" className="m-0 min-h-0 flex-1">
          <div className="h-full min-h-0">{previewPane}</div>
        </TabsContent>
      </Tabs>

      {mobileTab === "code" && !isMobileSearchMode && (
        <div className="relative z-40 flex h-11 shrink-0 items-stretch gap-1 border-t border-border-color bg-editor-bg px-1 py-1">
          {isMobileKeyboardOpen && (
            <div className="flex shrink-0 items-stretch gap-1 border-r border-border-color pr-1">
              <button
                type="button"
                onPointerDown={(event) => handleAccessoryCommandPointerDown(event, () => editorRef.current?.undo())}
                onClick={(event) => handleAccessoryCommandClick(event, () => editorRef.current?.undo())}
                onKeyDown={(event) => handleAccessoryCommandKeyDown(event, () => editorRef.current?.undo())}
                disabled={!editorControlState.canUndo}
                className="flex h-full w-10 shrink-0 items-center justify-center rounded border border-border-color bg-panel-bg text-text-emphasis transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue disabled:opacity-30"
                aria-label="Undo"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onPointerDown={(event) => handleAccessoryCommandPointerDown(event, () => editorRef.current?.redo())}
                onClick={(event) => handleAccessoryCommandClick(event, () => editorRef.current?.redo())}
                onKeyDown={(event) => handleAccessoryCommandKeyDown(event, () => editorRef.current?.redo())}
                disabled={!editorControlState.canRedo}
                className="flex h-full w-10 shrink-0 items-center justify-center rounded border border-border-color bg-panel-bg text-text-emphasis transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue disabled:opacity-30"
                aria-label="Redo"
              >
                <Redo2 className="h-4 w-4" />
              </button>
            </div>
          )}
          <div className="flex min-w-0 flex-1 items-stretch gap-1.5 overflow-x-auto">
            {SYNTAX_INSERTS.map((item) => (
              <button
                key={item.label}
                type="button"
                onPointerDown={handleTapPointerDown}
                onPointerMove={handleTapPointerMove}
                onPointerUp={(event) => handleTapPointerUp(event, () => insertAtCursor(item.insert))}
                onPointerCancel={handleTapPointerCancel}
                onLostPointerCapture={handleTapPointerCancel}
                onClick={(event) => handleInsertClick(event, item.insert)}
                onKeyDown={(event) => handleInsertKeyDown(event, item.insert)}
                className="flex h-full min-w-10 shrink-0 items-center justify-center rounded border border-border-color bg-panel-bg px-2 font-mono text-[0.8125rem] font-medium text-text-emphasis transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
                aria-label={`Insert ${item.label}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex shrink-0 items-stretch gap-1 border-l border-border-color pl-1">
            {isMobileKeyboardOpen && problemCount > 0 && (
              <button
                type="button"
                onClick={handleProblemsChipClick}
                className={`flex h-full min-w-10 shrink-0 items-center justify-center gap-1 rounded border border-border-color bg-panel-bg px-2 text-[0.8125rem] font-medium tabular-nums transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue ${problemIndicatorClass}`}
                aria-label={`Open problems, ${problemCount} found`}
              >
                <ProblemsIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {problemCount}
              </button>
            )}
            <button
              type="button"
              onPointerDown={handleSnippetsTogglePointerDown}
              onClick={handleSnippetsToggleClick}
              onKeyDown={handleSnippetsToggleKeyDown}
              aria-pressed={mobileDrawer === "snippets"}
              aria-label="Snippets"
              className={`flex h-full shrink-0 items-center justify-center gap-1.5 rounded border border-border-color bg-panel-bg text-[0.8125rem] font-medium text-text-emphasis transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue aria-pressed:border-accent-blue aria-pressed:text-accent-blue ${isMobileKeyboardOpen ? "w-10" : "min-w-[6.5rem] px-3"}`}
            >
              <ScrollText className="h-4 w-4" />
              {!isMobileKeyboardOpen && "Snippets"}
            </button>
          </div>
        </div>
      )}

      {!isMobileSearchMode && !isMobileKeyboardOpen && (
        <div
          className="relative z-40 flex h-12 shrink-0 border-t border-border-color bg-panel-bg"
        >
          {mobileTab === "code" ? (
            <>
              <div className="flex shrink-0 items-stretch px-1">
                <Button type="button" variant="ghost" onClick={() => editorRef.current?.undo()} disabled={!editorControlState.canUndo} aria-label="Undo" className="h-full w-10 rounded-none p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis disabled:opacity-30">
                  <Undo2 className="h-4 w-4" />
                </Button>
                <Button type="button" variant="ghost" onClick={() => editorRef.current?.redo()} disabled={!editorControlState.canRedo} aria-label="Redo" className="h-full w-10 rounded-none p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis disabled:opacity-30">
                  <Redo2 className="h-4 w-4" />
                </Button>
                <Button type="button" variant="ghost" onClick={onToggleFind} aria-label={editorControlState.isFindVisible ? "Close find and replace" : "Find and replace"} aria-pressed={editorControlState.isFindVisible} className="h-full w-10 rounded-none p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis aria-pressed:bg-accent aria-pressed:text-accent-blue">
                  <Search className="h-4 w-4" />
                </Button>
              </div>
              <div className="my-2 w-px shrink-0 bg-border-color" aria-hidden="true" />
            </>
          ) : (
            <>
              <div className="flex shrink-0 items-stretch px-1">
                <Button type="button" variant="ghost" onClick={onStepBack} disabled={!canStepBack || !hasRuntimeState} aria-label="Back to previous choice" className="h-full w-11 rounded-none p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis disabled:opacity-30">
                  <ArrowLeft className="h-4 w-4" />
                </Button>
                <Button type="button" variant="ghost" onClick={onRestart} disabled={!hasRuntimeState} aria-label="Restart story from beginning" className="h-full w-11 rounded-none p-0 text-text-secondary hover:bg-accent hover:text-text-emphasis disabled:opacity-30">
                  <RotateCcw className="h-4 w-4" />
                </Button>
              </div>
              <div className="my-2 w-px shrink-0 bg-border-color" aria-hidden="true" />
            </>
          )}
          <Button variant="ghost" onClick={() => handleMobileDrawerToggle("problems")} aria-label={`Problems ${problemCount}`} aria-pressed={mobileDrawer === "problems"} className="h-full min-w-0 flex-1 rounded-none justify-center gap-1.5 px-1 text-[0.75rem] text-text-primary hover:bg-accent hover:text-text-emphasis aria-pressed:bg-accent aria-pressed:text-text-emphasis min-[360px]:gap-2 min-[360px]:text-[0.8125rem]">
            <ProblemsIcon className={`h-4 w-4 ${problemIndicatorClass ?? "text-accent-blue"}`} aria-hidden="true" />
            <span className="hidden min-[340px]:inline">Problems</span>
            <span className={`tabular-nums ${problemIndicatorClass ?? "text-text-secondary"}`}>{problemCount}</span>
          </Button>
          <Button variant="ghost" onClick={() => handleMobileDrawerToggle("variables")} aria-label={variableCount === null ? "Variables unavailable" : `Variables ${variableCount}`} aria-pressed={mobileDrawer === "variables"} className="h-full min-w-0 flex-1 rounded-none justify-center gap-1.5 px-1 text-[0.75rem] text-text-primary hover:bg-accent hover:text-text-emphasis aria-pressed:bg-accent aria-pressed:text-text-emphasis min-[360px]:gap-2 min-[360px]:text-[0.8125rem]">
            <List className="h-4 w-4 text-accent-blue" />
            <span className="hidden min-[340px]:inline">Variables</span>
            <span className="tabular-nums text-text-secondary">{variableCountLabel}</span>
          </Button>
        </div>
      )}

      <Drawer open={mobileDrawer !== null} onOpenChange={(open) => !open && setMobileDrawer(null)}>
        <DrawerContent
          className="h-auto max-h-[72vh] overflow-hidden border-border-color bg-panel-bg text-text-primary"
          style={mobileDrawerStyle}
        >
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-color px-4">
            <DrawerTitle className="text-[0.875rem] font-semibold text-text-emphasis">
              {drawerTitle}
            </DrawerTitle>
            <DrawerDescription className="sr-only">
              {drawerDescription}
            </DrawerDescription>
            <Button variant="ghost" size="sm" onClick={() => setMobileDrawer(null)} className="h-8 w-8 p-0 hover:bg-accent" aria-label="Close drawer">
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto" data-vaul-no-drag>
            {mobileDrawer === "variables" ? mobileVariablesPane : null}
            {mobileDrawer === "problems" ? mobileProblemsPane : null}
            {mobileDrawer === "snippets" ? (
              <div className="px-3 py-3">
                {onCreateCustomSnippet && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onCreateCustomSnippet}
                    aria-label="New custom snippet"
                    className="mb-3 w-full justify-center gap-1.5 border border-border-color"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New
                  </Button>
                )}
                {snippetsByCategory.map((group) => (
                  <section key={group.category} className="mb-4 last:mb-0">
                    <h3 className="mb-2 px-1 text-[0.75rem] font-semibold text-text-secondary">
                      {group.category}
                    </h3>
                    <div className="space-y-2">
                      {group.snippets.map((snippet) => {
                        const isExpanded = expandedSnippetId === snippet.id;
                        return (
                          <div
                            key={snippet.id}
                            className="overflow-hidden rounded border border-border-color bg-editor-bg transition-colors data-[expanded=true]:border-accent-blue/60"
                            data-expanded={isExpanded}
                          >
                            <button
                              type="button"
                              onPointerDown={(event) => event.stopPropagation()}
                              onClick={() => setExpandedSnippetId((id) => id === snippet.id ? null : snippet.id)}
                              aria-expanded={isExpanded}
                              className="flex w-full items-center gap-3 p-3 text-left text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-2">
                                  <span className="text-[0.875rem] font-medium text-text-emphasis">
                                    {snippet.label}
                                  </span>
                                  <span className="shrink-0 font-mono text-[0.6875rem] text-text-secondary">
                                    {snippet.aliases[0]}
                                  </span>
                                </span>
                                <span className="mt-0.5 block truncate text-[0.75rem] leading-snug text-text-secondary">
                                  {snippet.description}
                                </span>
                              </span>
                              <ChevronDown
                                className={`h-4 w-4 shrink-0 text-text-secondary transition-transform ${isExpanded ? "rotate-180" : ""}`}
                                aria-hidden="true"
                              />
                            </button>
                            {isExpanded && (
                              <div className="border-t border-border-color px-3 pb-3 pt-2">
                                <code className="block whitespace-pre-wrap rounded bg-panel-bg px-2 py-1.5 font-mono text-[0.75rem] leading-relaxed text-text-primary">
                                  {getSnippetPreview(snippet)}
                                </code>
                                <button
                                  type="button"
                                  onPointerDown={handleTapPointerDown}
                                  onPointerMove={handleTapPointerMove}
                                  onPointerUp={(event) => handleTapPointerUp(event, () => insertAtCursor(getSnippetInsert(snippet.mobileInsert), true))}
                                  onPointerCancel={handleTapPointerCancel}
                                  onLostPointerCapture={handleTapPointerCancel}
                                  onClick={(event) => handleInsertClick(event, getSnippetInsert(snippet.mobileInsert), true)}
                                  onKeyDown={(event) => handleInsertKeyDown(event, getSnippetInsert(snippet.mobileInsert), true)}
                                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded bg-accent-blue px-3 py-2 text-[0.8125rem] font-medium text-editor-bg transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Insert
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            ) : null}
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
