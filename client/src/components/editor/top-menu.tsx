import { forwardRef, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Shortcut } from "@/components/ui/kbd";
import { toAriaKeyShortcuts } from "@/lib/keyboard-shortcuts";
import { Archive, CircleAlert, CircleCheckBig, CirclePause, ChevronDown, Clock, Copy, Download, LoaderCircle, PenTool, Upload, File, FilePlus2, FolderOpen, ListTree, Save, Play, Settings, X, Menu, type LucideIcon } from "lucide-react";
import type { ShortcutKey } from "@/lib/keyboard-shortcuts";
import { EditableTitle } from "@/components/ui/editable-title";
import { StoryExportMenu } from "./story-export-menu";
import { lazyDialog } from "./dialog-load-error";
import type { StoredInkDocument } from "@/lib/file-operations";
import { tryParseInkProject } from "@/lib/ink-project";
import type {
  HtmlExportFont,
  HtmlExportOptions,
  HtmlExportRequest,
  HtmlExportTheme,
  StoryHtmlExportResult,
} from "@/features/export/html-export-options";
import type { StoryMetadata, ThemeName } from "@/lib/tag-interpreter";

const LazyPlayableHtmlExportDialog = lazyDialog(
  async () => (await import("./playable-html-export-dialog")).PlayableHtmlExportDialog,
  "Could not open HTML export",
);


/** Inline expand/collapse row for the mobile menu. Items render in the drawer, not a popover. */
function MobileMenuDisclosure({
  id,
  icon,
  label,
  open,
  onToggle,
  children,
}: {
  id: string;
  icon: React.ReactNode;
  label: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className="w-full justify-start gap-2"
      >
        {icon}
        {label}
        <ChevronDown
          className={cn(
            "ml-auto h-4 w-4 text-text-secondary transition-transform duration-200 motion-reduce:transition-none",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </Button>
      <div id={id} className={cn("gap-1 pl-6 pt-1", open ? "grid" : "hidden")}>
        {children}
      </div>
    </div>
  );
}

/**
 * Desktop toolbar tiers. Above 1120px every action keeps its text label;
 * between md and 1120px the same actions render icon-only (with tooltips)
 * so nothing has to be hidden behind the hamburger.
 */
export type ToolbarVariant = "labels" | "icons";

interface ToolbarActionButtonProps extends ComponentPropsWithoutRef<typeof Button> {
  icon: LucideIcon;
  label: string;
  showLabel: boolean;
}

/** One toolbar action, rendered with or without its text label. */
const ToolbarActionButton = forwardRef<HTMLButtonElement, ToolbarActionButtonProps>(
  ({ icon: Icon, label, showLabel, className, ...props }, ref) => (
    <Button
      ref={ref}
      variant="ghost"
      size="sm"
      aria-label={showLabel ? undefined : label}
      className={cn(
        "text-[0.8125rem] text-text-primary hover:bg-accent hover:text-text-emphasis data-[state=open]:bg-accent data-[state=open]:text-text-emphasis",
        showLabel ? "h-8 gap-1.5 px-2.5" : "h-8 w-8 p-0",
        className,
      )}
      {...props}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {showLabel ? label : null}
    </Button>
  ),
);
ToolbarActionButton.displayName = "ToolbarActionButton";

/** Wraps a trigger in a Tooltip only when the button has no visible label. */
function ToolbarTooltip({
  enabled,
  label,
  shortcut,
  children,
}: {
  enabled: boolean;
  label: string;
  shortcut?: readonly ShortcutKey[];
  children: ReactNode;
}) {
  if (!enabled) return <>{children}</>;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="bottom" shortcut={shortcut}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

interface TopMenuProps {
  title: string;
  knots: string[];
  onNew: () => void;
  onNewFile?: () => void;
  onOpen: () => void;
  recentFiles: StoredInkDocument[];
  currentFileName: string;
  currentSaveFileName?: string;
  exportMetadata: StoryMetadata;
  savedHtmlExport?: HtmlExportOptions;
  storyTypeface: HtmlExportFont;
  onOpenRecent: (fileName: string) => void;
  onSave: () => void;
  onDuplicateProject: () => void;
  onManageSaves: () => void;
  onTitleChange: (newTitle: string) => void;
  onRun: () => void;
  onOpenSettings: () => void;
  onExportInk: () => void | Promise<void>;
  onExportProject?: () => void | Promise<void>;
  onExportProjectZip?: () => void | Promise<void>;
  onExportJson: () => void | Promise<void>;
  resolvedTheme: ThemeName;
  resolvedFromSystem: boolean;
  onExportHtml: (request: HtmlExportRequest) => StoryHtmlExportResult | Promise<StoryHtmlExportResult>;
  onSetFileTheme: (theme: HtmlExportTheme) => void;
  onStoryTypefaceChange: (font: HtmlExportFont) => void;
  isExporting?: boolean;
  hasMultipleFiles?: boolean;
  onNavigateToKnot?: (knotName: string) => void;
  saveState?: "dirty" | "saving" | "saved" | "error" | "disabled";
  openStorageDetailsSignal?: number;
  focusRequestedStorageDetails?: boolean;
  saveErrorMessage?: string;
}

export function TopMenu({
  title,
  knots,
  onNew,
  onNewFile,
  onOpen,
  recentFiles,
  currentFileName,
  currentSaveFileName = currentFileName,
  exportMetadata,
  savedHtmlExport,
  storyTypeface,
  onOpenRecent,
  onSave,
  onDuplicateProject,
  onManageSaves,
  onTitleChange,
  onRun,
  onOpenSettings,
  onExportInk,
  onExportProject,
  onExportProjectZip,
  onExportJson,
  resolvedTheme,
  resolvedFromSystem,
  onExportHtml,
  onSetFileTheme,
  onStoryTypefaceChange,
  isExporting = false,
  hasMultipleFiles = false,
  onNavigateToKnot,
  saveState = "saved",
  openStorageDetailsSignal = 0,
  focusRequestedStorageDetails = false,
  saveErrorMessage,
}: TopMenuProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobileExportOpen, setIsMobileExportOpen] = useState(false);
  const [isMobileOpenOpen, setIsMobileOpenOpen] = useState(false);
  const [isHtmlExportOpen, setIsHtmlExportOpen] = useState(false);
  // The dialog's code loads on first open, then stays mounted so it can animate closed.
  const [hasOpenedHtmlExport, setHasOpenedHtmlExport] = useState(false);
  if (isHtmlExportOpen && !hasOpenedHtmlExport) setHasOpenedHtmlExport(true);
  const [isSaveDetailsOpen, setIsSaveDetailsOpen] = useState(false);
  const skipSaveDetailsFocusRestoreRef = useRef(false);
  const autoOpenedSaveDetailsRef = useRef(false);
  const focusRequestedSaveDetailsRef = useRef(false);
  const autoOpenReturnFocusRef = useRef<HTMLElement | null>(null);
  const lastAutoOpenSignalRef = useRef(0);
  // Three toolbar tiers: labels (>=1120px), icon-only (md..1120px), and the
  // Run + hamburger sheet below md.
  const hasDesktopToolbar = useMediaQuery("(min-width: 768px)");
  const hasToolbarLabels = useMediaQuery("(min-width: 1120px)");
  const hasRunLabel = useMediaQuery("(min-width: 900px)");
  const showSaveLabels = useMediaQuery("(min-width: 1280px)");
  const toolbarVariant: ToolbarVariant = hasToolbarLabels ? "labels" : "icons";
  const showLabels = toolbarVariant === "labels";
  const showRunLabel = hasToolbarLabels || hasRunLabel;
  const recentProjects = useMemo(() => recentFiles.slice(0, 8).map((file) => ({
    file,
    name: tryParseInkProject(file.content)?.name ?? file.settings?.title ?? file.name.replace(/\.ink$/i, ""),
  })), [recentFiles]);
  // "New ink file" hands focus to the inline rename in the files pane; skip the menu's focus restore.
  const skipNewMenuFocusRestoreRef = useRef(false);

  // Keep current state visible; reduce the stable saved state to a check after confirmation.
  const getSaveStatus = () => {
    if (saveErrorMessage) return { label: "Save failed", announcement: "Save failed", kind: "error" as const };
    switch (saveState) {
      case "dirty":    return { label: "Saving…", announcement: "Saving changes", kind: "dirty" as const };
      case "saving":   return { label: "Saving…", announcement: "Saving changes", kind: "saving" as const };
      case "error":    return { label: "Save failed", announcement: "Save failed", kind: "error" as const };
      case "disabled": return { label: "Autosave disabled", compactLabel: "Autosave off", announcement: "Autosave disabled", kind: "disabled" as const };
      default:         return { label: "Saved", announcement: "Autosaved in this browser", kind: "saved" as const };
    }
  };

  const saveStatus = getSaveStatus();
  const exportsProjectBackup = hasMultipleFiles && Boolean(onExportProject);
  const backupActionLabel = exportsProjectBackup ? "Export project backup" : "Export story backup";
  const backupDescription = exportsProjectBackup
    ? "Export an .inkpad file to keep a separate copy of this project."
    : "Export an .ink file to keep a separate copy of this story.";
  const saveDetailsHeading = saveStatus.kind === "saved"
    ? "Saved in this browser"
    : saveStatus.kind === "error"
      ? "Couldn’t save changes"
      : saveStatus.kind === "disabled"
        ? "Autosave unavailable"
        : "Saving changes";
  const saveDetailsMessage = saveStatus.kind === "saved"
    ? "Your work is saved automatically in this browser, without an account or cloud storage."
    : saveStatus.kind === "error"
      ? `Your latest changes weren’t saved in this browser. ${saveErrorMessage ?? "An error prevented saving your latest changes."}`
      : saveStatus.kind === "disabled"
        ? "Autosave is unavailable in this browser. Export a backup to keep a separate copy."
        : saveStatus.kind === "dirty"
          ? "Your latest changes are waiting to be saved in this browser."
          : "InkPad is saving your latest changes in this browser.";
  const saveDetailsBackupMessage = saveStatus.kind === "saved"
    ? `Export your ${exportsProjectBackup ? "project" : "story"} regularly to keep a separate copy. Your browser can clear saved projects.`
    : saveStatus.kind === "error"
      ? "Export a backup just in case. Clearing browser data may remove saved projects."
      : saveStatus.kind === "disabled"
        ? "Export a backup to keep a separate copy. Clearing browser data may remove saved projects."
        : "You can export a backup at any time. Clearing browser data may remove saved projects.";
  const saveDetailsIcon = saveStatus.kind === "saved"
    ? CircleCheckBig
    : saveStatus.kind === "error"
      ? CircleAlert
      : saveStatus.kind === "disabled"
        ? CirclePause
        : LoaderCircle;
  const SaveDetailsIcon = saveDetailsIcon;
  const [showSavedConfirmation, setShowSavedConfirmation] = useState(true);
  const previousSaveStateRef = useRef(saveStatus.kind);
  const [showCheckAnimation, setShowCheckAnimation] = useState(false);

  useEffect(() => {
    if (openStorageDetailsSignal <= lastAutoOpenSignalRef.current) return;
    lastAutoOpenSignalRef.current = openStorageDetailsSignal;
    autoOpenReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    autoOpenedSaveDetailsRef.current = true;
    focusRequestedSaveDetailsRef.current = focusRequestedStorageDetails;
    setIsSaveDetailsOpen(true);
  }, [openStorageDetailsSignal, focusRequestedStorageDetails]);

  useEffect(() => {
    if (!isSaveDetailsOpen || !autoOpenedSaveDetailsRef.current) return;
    const closeFromEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setIsSaveDetailsOpen(false);
    };
    document.addEventListener("keydown", closeFromEscape, true);
    return () => document.removeEventListener("keydown", closeFromEscape, true);
  }, [isSaveDetailsOpen]);

  useEffect(() => {
    if (saveStatus.kind !== "saved") {
      setShowSavedConfirmation(true);
      return;
    }

    setShowSavedConfirmation(true);
    const timeout = window.setTimeout(() => setShowSavedConfirmation(false), 3500);
    return () => window.clearTimeout(timeout);
  }, [saveStatus.kind]);

  useLayoutEffect(() => {
    const justSaved = saveStatus.kind === "saved" && previousSaveStateRef.current !== "saved";
    previousSaveStateRef.current = saveStatus.kind;
    if (!justSaved) {
      if (saveStatus.kind !== "saved") setShowCheckAnimation(false);
      return;
    }
    setShowCheckAnimation(true);
    const timeout = window.setTimeout(() => setShowCheckAnimation(false), 550);
    return () => window.clearTimeout(timeout);
  }, [saveStatus.kind]);

  const handleExportBackup = () => {
    setIsSaveDetailsOpen(false);
    window.setTimeout(() => {
      if (exportsProjectBackup && onExportProject) {
        void onExportProject();
      } else {
        void onExportInk();
      }
    }, 0);
  };

  const handleManageSavedProjects = () => {
    skipSaveDetailsFocusRestoreRef.current = true;
    setIsSaveDetailsOpen(false);
    window.setTimeout(onManageSaves, 0);
  };

  const hasKnots = knots.length > 0;

  const handleKnotNavigation = (knotName: string) => {
    if (knotName && onNavigateToKnot) {
      onNavigateToKnot(knotName);
    }
  };

  const formatRecentFileTime = (timestamp: number) => {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(timestamp));
  };

  const renderRecentFilesMenu = () => (
    <DropdownMenuContent align="start" className="w-[288px] border-border-color bg-panel-bg p-1.5 shadow-md">
      <DropdownMenuItem
        onClick={onOpen}
        className="group flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 focus:bg-accent"
      >
        <FolderOpen className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary transition-colors group-focus:text-text-emphasis" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[0.875rem] font-medium leading-tight text-text-emphasis">Open from disk…</span>
          <span className="text-[0.75rem] leading-snug text-text-secondary">.ink, .inkpad, or .zip</span>
        </div>
        <DropdownMenuShortcut className="mt-0.5 pl-2">
          <Shortcut keys={["mod", "o"]} />
        </DropdownMenuShortcut>
      </DropdownMenuItem>

      <DropdownMenuSeparator className="my-1 bg-border-color/60" />

      <DropdownMenuLabel className="flex items-center gap-1.5 px-2 pb-1 pt-2 text-[0.75rem] font-medium uppercase tracking-[0.05em] text-text-secondary">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        Recent
      </DropdownMenuLabel>
      {recentFiles.length === 0 ? (
        <DropdownMenuItem disabled className="px-2 py-1.5 text-[0.8125rem] text-text-secondary">
          No saved projects yet
        </DropdownMenuItem>
      ) : (
        recentProjects.map(({ file, name }) => {
          const isCurrent = file.name === currentSaveFileName;
          return (
            <DropdownMenuItem
              key={file.name}
              onClick={() => onOpenRecent(file.name)}
              className="group flex cursor-pointer flex-col items-stretch gap-0.5 rounded-md px-2 py-1.5 focus:bg-accent"
            >
              <span className="flex min-w-0 items-center justify-between gap-3">
                <span className="truncate text-[0.875rem] font-medium leading-tight text-text-emphasis">
                  {name}
                </span>
                {isCurrent && (
                  <span className="shrink-0 rounded-full border border-accent-blue/40 bg-accent-blue/10 px-1.5 py-px text-[0.625rem] font-medium uppercase tracking-[0.05em] leading-4 text-accent-blue">
                    Open
                  </span>
                )}
              </span>
              <span className="flex min-w-0 items-center gap-1.5 text-[0.75rem] leading-snug text-text-secondary">
                <span className="truncate">{file.name}</span>
                <span aria-hidden="true">·</span>
                <span className="shrink-0 tabular-nums">{formatRecentFileTime(file.lastSavedAt ?? file.lastModified)}</span>
              </span>
            </DropdownMenuItem>
          );
        })
      )}

      <DropdownMenuSeparator className="my-1 bg-border-color/60" />

      <DropdownMenuItem
        onClick={onManageSaves}
        className="group flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 focus:bg-accent"
      >
        <Archive className="h-4 w-4 shrink-0 text-text-secondary transition-colors group-focus:text-text-emphasis" />
        <span className="text-[0.875rem] font-medium leading-tight text-text-emphasis">Manage projects…</span>
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  const renderNewMenu = () => {
    if (!onNewFile) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <ToolbarActionButton
              icon={File}
              label="New"
              showLabel={showLabels}
              onClick={onNew}
              aria-label="New project"
              aria-keyshortcuts={toAriaKeyShortcuts(["mod", "n"])}
            />
          </TooltipTrigger>
          <TooltipContent side="bottom" shortcut={["mod", "n"]}>New project</TooltipContent>
        </Tooltip>
      );
    }

    return (
      <DropdownMenu>
        <ToolbarTooltip enabled={!showLabels} label="New">
          <DropdownMenuTrigger asChild>
            <ToolbarActionButton icon={FilePlus2} label="New" showLabel={showLabels} />
          </DropdownMenuTrigger>
        </ToolbarTooltip>
        <DropdownMenuContent
          align="start"
          className="w-52 bg-panel-bg border-border-color"
          onCloseAutoFocus={(event) => {
            if (!skipNewMenuFocusRestoreRef.current) return;
            skipNewMenuFocusRestoreRef.current = false;
            event.preventDefault();
          }}
        >
          <DropdownMenuItem
            onClick={() => {
              skipNewMenuFocusRestoreRef.current = true;
              onNewFile();
            }}
            className="cursor-pointer"
          >
            <FilePlus2 className="h-4 w-4" />
            New ink file
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onNew} className="cursor-pointer">
            <File className="h-4 w-4" />
            New project
            <DropdownMenuShortcut>
              <Shortcut keys={["mod", "n"]} />
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <div
      data-testid="top-menu"
      className="flex h-11 items-center justify-between gap-2 overflow-hidden border-b border-border-color bg-panel-bg px-2 md:h-[52px] md:gap-2.5 md:px-3"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 md:gap-2.5">
        <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
          <PenTool className="h-5 w-5 rotate-[-90deg] text-accent-blue" strokeWidth={2.25} />
          <span className="hidden text-[0.9375rem] font-semibold text-text-emphasis min-[360px]:inline">
            inkpad
          </span>
        </div>
        
        <div className="flex min-w-0 flex-1 items-center gap-1 border-l border-border-color pl-2 md:w-[210px] md:flex-none md:pl-2.5 min-[1280px]:w-[360px]">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <EditableTitle
              title={title}
              onTitleChange={onTitleChange}
              className="h-8 min-w-0 flex-initial px-1"
            />
            <span role="status" aria-live="polite" className="sr-only">{saveStatus.announcement}</span>
            <Popover open={isSaveDetailsOpen} onOpenChange={setIsSaveDetailsOpen}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label={`${saveStatus.announcement}. Storage and export details`}
                      className="flex h-9 w-[6.5rem] shrink-0 items-center gap-1.5 rounded-sm px-1 text-left text-text-secondary hover:text-text-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
                      data-testid="save-status-trigger"
                    >
                      {saveStatus.kind === "dirty" || saveStatus.kind === "saving" ? <LoaderCircle className="save-status-spinner h-4 w-4 shrink-0 text-text-secondary" aria-hidden="true" /> : null}
                      {saveStatus.kind === "saved" ? (
                        <svg className="save-status-check h-4 w-4 shrink-0 text-success" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path className={cn("save-status-check-path", showCheckAnimation && "is-animating")} d="m5 12 4 4L19 6" pathLength={1} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : null}
                      {saveStatus.kind === "error" ? <CircleAlert className="h-3.5 w-3.5 shrink-0 text-error" aria-hidden="true" /> : null}
                      {saveStatus.kind === "disabled" ? <CirclePause className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" /> : null}
                      {(saveStatus.kind === "saved" && showSavedConfirmation)
                        || saveStatus.kind === "error"
                        || saveStatus.kind === "disabled"
                        || saveStatus.kind === "dirty"
                        || saveStatus.kind === "saving" ? (
                        <span className={cn("whitespace-nowrap text-[0.6875rem] font-medium leading-tight md:text-xs", saveStatus.kind === "error" && "text-error")}>
                          {saveStatus.kind === "dirty" || saveStatus.kind === "saving"
                            ? saveStatus.label
                            : saveStatus.kind === "saved" ? "Saved" : saveStatus.kind === "disabled" && !showSaveLabels ? saveStatus.compactLabel : saveStatus.label}
                        </span>
                      ) : null}
                    </button>
                  </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom">{saveStatus.announcement}. Open for storage and export details.</TooltipContent>
              </Tooltip>
              <PopoverContent
                side="bottom"
                align="start"
                sideOffset={8}
                collisionPadding={12}
                aria-labelledby="save-storage-details-title"
                onOpenAutoFocus={(event) => {
                  if (autoOpenedSaveDetailsRef.current && !focusRequestedSaveDetailsRef.current) event.preventDefault();
                }}
                onCloseAutoFocus={(event) => {
                  if (autoOpenedSaveDetailsRef.current) {
                    event.preventDefault();
                    if (focusRequestedSaveDetailsRef.current || (event.currentTarget instanceof HTMLElement && event.currentTarget.contains(document.activeElement))) {
                      autoOpenReturnFocusRef.current?.focus({ preventScroll: true });
                    }
                    autoOpenedSaveDetailsRef.current = false;
                  }
                  if (skipSaveDetailsFocusRestoreRef.current) {
                    event.preventDefault();
                    skipSaveDetailsFocusRestoreRef.current = false;
                  }
                }}
                className="w-[min(20rem,calc(100vw-2rem))] space-y-3 p-3 text-left text-sm leading-relaxed text-text-primary"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 id="save-storage-details-title" className="flex min-w-0 items-center gap-2 text-[0.875rem] font-semibold leading-tight text-text-emphasis">
                    <SaveDetailsIcon className={cn("h-4 w-4 shrink-0", saveStatus.kind === "saved" && "text-success", saveStatus.kind === "error" && "text-error", saveStatus.kind === "disabled" && "text-warning", (saveStatus.kind === "saving" || saveStatus.kind === "dirty") && "save-status-spinner text-text-secondary")} aria-hidden="true" />
                    {saveDetailsHeading}
                  </h2>
                  <Button type="button" variant="ghost" size="icon" aria-label="Close save and backup details" className="-mr-1 h-7 w-7 shrink-0" onClick={() => setIsSaveDetailsOpen(false)}>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
                <p className={saveStatus.kind === "error" ? "text-error" : undefined}>{saveDetailsMessage}</p>
                <p>{saveDetailsBackupMessage}</p>
                <div className="space-y-2 border-t border-border-color pt-3">
                  <p>{backupDescription}</p>
                  <Button type="button" onClick={handleExportBackup} disabled={isExporting} className="h-9 w-full justify-start text-sm font-medium">
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {isExporting ? "Preparing…" : backupActionLabel}
                  </Button>
                  <Button type="button" variant="ghost" onClick={handleManageSavedProjects} className="h-9 w-full justify-start text-sm font-medium">
                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                    Manage projects
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>
        
        {hasDesktopToolbar && (
        <div className="flex items-center gap-0.5">
          {renderNewMenu()}

          <DropdownMenu>
            <ToolbarTooltip enabled={!showLabels} label="Open" shortcut={["mod", "o"]}>
              <DropdownMenuTrigger asChild>
                <ToolbarActionButton icon={FolderOpen} label="Open" showLabel={showLabels} />
              </DropdownMenuTrigger>
            </ToolbarTooltip>
            {renderRecentFilesMenu()}
          </DropdownMenu>

          <DropdownMenu>
            <ToolbarTooltip enabled={!showLabels} label="Save" shortcut={["mod", "s"]}>
              <DropdownMenuTrigger asChild>
                <ToolbarActionButton icon={Save} label="Save" showLabel={showLabels} />
              </DropdownMenuTrigger>
            </ToolbarTooltip>
            <DropdownMenuContent align="start" className="w-64 bg-panel-bg border-border-color">
              <DropdownMenuItem onClick={onSave} className="cursor-pointer">
                <Save className="h-4 w-4" />
                Save
                <DropdownMenuShortcut>
                  <Shortcut keys={["mod", "s"]} />
                </DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onDuplicateProject} className="cursor-pointer">
                <Copy className="h-4 w-4" />
                Duplicate project…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <p className="px-2 py-1.5 text-xs text-text-secondary">
                Projects are saved in this browser.
              </p>
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="mx-1 h-4 w-px bg-border-color" />
          
          <StoryExportMenu
            onExportInk={onExportInk}
            onExportProject={onExportProject}
            onExportProjectZip={onExportProjectZip}
            onExportJson={onExportJson}
            onConfigureHtml={() => setIsHtmlExportOpen(true)}
            hasMultipleFiles={hasMultipleFiles}
            isExporting={isExporting}
            iconOnly={!showLabels}
          />

          <div className="mx-1 h-4 w-px bg-border-color" />

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                onClick={onOpenSettings}
                className="h-8 w-8 p-0 text-text-primary hover:bg-accent hover:text-text-emphasis"
                aria-label="Open settings"
              >
                <Settings className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Settings</TooltipContent>
          </Tooltip>
        </div>
        )}
      </div>

      {hasDesktopToolbar && (
      <div className="flex shrink-0 items-center gap-2">
        {showLabels ? (
          <Select onValueChange={handleKnotNavigation} disabled={!hasKnots}>
            <SelectTrigger
              aria-label="Navigate to knot"
              className="h-8 min-w-[156px] border-border-color bg-panel-bg px-2.5 text-[0.8125rem] text-text-emphasis transition-colors hover:bg-accent focus:border-accent-blue disabled:opacity-40 data-[placeholder]:text-text-secondary"
            >
              <SelectValue placeholder={hasKnots ? "Navigate to knot..." : "No knots yet"} />
            </SelectTrigger>
            <SelectContent className="bg-panel-bg border-border-color">
              {knots.map((knot) => (
                <SelectItem key={knot} value={knot} className="text-text-secondary focus:text-text-emphasis focus:bg-accent cursor-pointer">
                  → {knot}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : !hasKnots ? (
          // `disabled` would take pointer events with it and swallow the
          // tooltip, so the empty state stays hoverable and explains itself.
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                aria-disabled="true"
                aria-label="Navigate to knot"
                onClick={(event) => event.preventDefault()}
                className="h-8 w-8 cursor-default p-0 text-text-primary opacity-40 hover:bg-transparent hover:text-text-primary"
              >
                <ListTree className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">No knots yet</TooltipContent>
          </Tooltip>
        ) : (
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Navigate to knot"
                    className="h-8 w-8 p-0 text-text-primary hover:bg-accent hover:text-text-emphasis data-[state=open]:bg-accent data-[state=open]:text-text-emphasis"
                  >
                    <ListTree className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent side="bottom">Navigate to knot</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="max-h-[60vh] w-56 overflow-y-auto border-border-color bg-panel-bg">
              <DropdownMenuLabel className="px-2 pb-1 pt-2 text-[0.75rem] font-medium uppercase tracking-[0.05em] text-text-secondary">
                Knots
              </DropdownMenuLabel>
              {knots.map((knot) => (
                <DropdownMenuItem
                  key={knot}
                  onClick={() => handleKnotNavigation(knot)}
                  className="cursor-pointer text-text-secondary focus:bg-accent focus:text-text-emphasis"
                >
                  → {knot}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              onClick={onRun}
              aria-label="Run story"
              aria-keyshortcuts={toAriaKeyShortcuts(["mod", "enter"])}
              className={cn(
                "h-8 bg-success text-[0.8125rem] font-semibold text-editor-bg hover:brightness-105",
                showRunLabel ? "gap-1.5 px-3.5" : "w-8 p-0",
              )}
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              {showRunLabel ? "Run" : null}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" shortcut={["mod", "enter"]}>Compile and run story</TooltipContent>
        </Tooltip>
      </div>
      )}

      {!hasDesktopToolbar && (
      <div className="flex shrink-0 items-center gap-1">
        <Button
          onClick={onRun}
          size="sm"
          className="h-8 gap-1 bg-success px-2.5 text-[0.8125rem] font-semibold text-editor-bg hover:brightness-105"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          Run
        </Button>

        <Sheet
          open={isMobileMenuOpen}
          onOpenChange={(open) => {
            setIsMobileMenuOpen(open);
            if (!open) {
              setIsMobileOpenOpen(false);
              setIsMobileExportOpen(false);
            }
          }}
        >
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-9 w-9 p-0 hover:bg-accent hover:text-accent-foreground"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="right"
            className="flex w-[86vw] max-w-sm flex-col overflow-y-auto overscroll-contain touch-pan-y border-border-color bg-panel-bg p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] text-text-primary"
          >
            <SheetHeader className="mb-1 space-y-0 pr-8">
              <SheetTitle className="flex h-6 items-center text-[0.875rem] font-semibold text-text-emphasis">
                Menu
              </SheetTitle>
              <SheetDescription className="sr-only">
                File, export, navigation, and settings actions.
              </SheetDescription>
            </SheetHeader>

            <div className="space-y-3">
              <div className="grid gap-1">
                {onNewFile && (
                  <SheetClose asChild>
                    <Button variant="ghost" onClick={onNewFile} className="justify-start gap-2">
                      <FilePlus2 className="h-4 w-4" />
                      New ink file
                    </Button>
                  </SheetClose>
                )}
                <SheetClose asChild>
                  <Button variant="ghost" onClick={onNew} className="justify-start gap-2">
                    <File className="h-4 w-4" />
                    New project
                  </Button>
                </SheetClose>
                <MobileMenuDisclosure
                  id="mobile-open-items"
                  icon={<FolderOpen className="h-4 w-4" />}
                  label="Open"
                  open={isMobileOpenOpen}
                  onToggle={() => setIsMobileOpenOpen((open) => !open)}
                >
                  <SheetClose asChild>
                    <Button variant="ghost" onClick={onOpen} className="justify-start gap-2">
                      <Upload className="h-4 w-4" aria-hidden />
                      Import .ink, .inkpad, or .zip...
                    </Button>
                  </SheetClose>
                  <div className="flex items-center gap-2 px-4 pt-2 text-[0.75rem] font-medium text-text-secondary">
                    <Clock className="h-3.5 w-3.5" aria-hidden />
                    Recent
                  </div>
                  {recentFiles.length === 0 ? (
                    <p className="px-4 py-2 text-[0.8125rem] text-text-secondary">No saved projects</p>
                  ) : (
                    recentProjects.map(({ file, name }) => (
                      <SheetClose asChild key={file.name}>
                        <Button
                          variant="ghost"
                          onClick={() => onOpenRecent(file.name)}
                          className="h-auto flex-col items-start gap-0.5 py-2"
                        >
                          <span className="flex w-full items-center justify-between gap-3">
                            <span className="truncate text-text-emphasis">
                              {name}
                            </span>
                            {file.name === currentSaveFileName && (
                              <span className="text-[0.6875rem] text-accent-blue">open</span>
                            )}
                          </span>
                          <span className="text-[0.75rem] font-normal text-text-secondary">
                            {file.name} · {formatRecentFileTime(file.lastSavedAt ?? file.lastModified)}
                          </span>
                        </Button>
                      </SheetClose>
                    ))
                  )}
                </MobileMenuDisclosure>
                <SheetClose asChild>
                  <Button variant="ghost" onClick={onSave} className="justify-start gap-2">
                    <Save className="h-4 w-4" />
                    Save
                  </Button>
                </SheetClose>
                <SheetClose asChild>
                  <Button variant="ghost" onClick={onDuplicateProject} className="justify-start gap-2">
                    <Copy className="h-4 w-4" />
                    Duplicate project…
                  </Button>
                </SheetClose>
                <SheetClose asChild>
                  <Button variant="ghost" onClick={onManageSaves} className="justify-start gap-2">
                    <Archive className="h-4 w-4" />
                    Manage Projects...
                  </Button>
                </SheetClose>
              </div>

              <div className="border-t border-border-color pt-4">
                <MobileMenuDisclosure
                  id="mobile-export-items"
                  icon={<Download className="h-4 w-4" />}
                  label="Export"
                  open={isMobileExportOpen}
                  onToggle={() => setIsMobileExportOpen((open) => !open)}
                >
                  <SheetClose asChild>
                    <Button variant="ghost" onClick={onExportInk} disabled={isExporting} className="justify-start">
                      Current .ink file
                    </Button>
                  </SheetClose>
                  {hasMultipleFiles && onExportProject && (
                    <>
                      <SheetClose asChild>
                        <Button variant="ghost" onClick={onExportProject} disabled={isExporting} className="justify-start">
                          Full .inkpad project
                        </Button>
                      </SheetClose>
                      {onExportProjectZip && (
                        <SheetClose asChild>
                          <Button variant="ghost" onClick={onExportProjectZip} disabled={isExporting} className="justify-start">
                            Project ZIP
                          </Button>
                        </SheetClose>
                      )}
                    </>
                  )}
                  <SheetClose asChild>
                    <Button variant="ghost" onClick={onExportJson} disabled={isExporting} className="justify-start">
                      JSON
                    </Button>
                  </SheetClose>
                  <Button
                    variant="ghost"
                    disabled={isExporting}
                    className="justify-start"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setIsHtmlExportOpen(true);
                    }}
                  >
                    Playable HTML
                  </Button>
                </MobileMenuDisclosure>
              </div>

              <div className="border-t border-border-color pt-4">
                <div className="mb-2 px-3 text-[0.75rem] font-medium uppercase tracking-[0.08em] text-text-secondary">
                  Navigate to knot
                </div>
                <Select onValueChange={handleKnotNavigation} disabled={!hasKnots}>
                  <SelectTrigger
                    aria-label="Navigate to knot"
                    className="bg-panel-bg text-text-emphasis border-border-color focus:border-accent-blue"
                  >
                    <SelectValue placeholder={hasKnots ? "Choose knot..." : "No knots yet"} />
                  </SelectTrigger>
                  <SelectContent className="bg-panel-bg border-border-color">
                    {knots.map((knot) => (
                      <SelectItem key={knot} value={knot} className="text-text-secondary focus:text-text-emphasis focus:bg-accent cursor-pointer">
                        → {knot}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1 border-t border-border-color pt-4">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="justify-start gap-2"
                >
                  <Settings className="h-4 w-4" />
                  Settings
                </Button>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>
      )}
      {hasOpenedHtmlExport && (
      <Suspense fallback={null}>
      <LazyPlayableHtmlExportDialog
        open={isHtmlExportOpen}
        metadata={exportMetadata}
        savedOptions={savedHtmlExport}
        storyTypeface={storyTypeface}
        resolvedTheme={resolvedTheme}
        resolvedFromSystem={resolvedFromSystem}
        filename={currentFileName}
        isExporting={isExporting}
        onOpenChange={setIsHtmlExportOpen}
        onExport={onExportHtml}
        onSetFileTheme={onSetFileTheme}
        onStoryTypefaceChange={onStoryTypefaceChange}
      />
      </Suspense>
      )}
    </div>
  );
}
