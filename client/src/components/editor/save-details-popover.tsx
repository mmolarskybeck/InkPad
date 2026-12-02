import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SaveState } from "@/hooks/use-autosave";
import { Archive, CircleAlert, CircleCheckBig, CirclePause, Download, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface SaveDetailsPopoverProps {
  saveState: SaveState;
  saveErrorMessage?: string;
  openStorageDetailsSignal: number;
  focusRequestedStorageDetails: boolean;
  showSaveLabels: boolean;
  isExporting: boolean;
  onManageSaves: () => void;
  exportsProjectBackup: boolean;
  onExportBackup: () => void | Promise<void>;
}

export function SaveDetailsPopover({
  saveState,
  saveErrorMessage,
  openStorageDetailsSignal,
  focusRequestedStorageDetails,
  showSaveLabels,
  isExporting,
  onManageSaves,
  exportsProjectBackup,
  onExportBackup,
}: SaveDetailsPopoverProps) {
  const [isSaveDetailsOpen, setIsSaveDetailsOpen] = useState(false);
  const skipSaveDetailsFocusRestoreRef = useRef(false);
  const autoOpenedSaveDetailsRef = useRef(false);
  const focusRequestedSaveDetailsRef = useRef(false);
  const autoOpenReturnFocusRef = useRef<HTMLElement | null>(null);
  const lastAutoOpenSignalRef = useRef(0);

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
      void onExportBackup();
    }, 0);
  };

  const handleManageSavedProjects = () => {
    skipSaveDetailsFocusRestoreRef.current = true;
    setIsSaveDetailsOpen(false);
    window.setTimeout(onManageSaves, 0);
  };

  return (
    <>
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
    </>
  );
}
