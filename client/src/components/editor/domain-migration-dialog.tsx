import { useEffect, useRef, useState } from "react";
import { ArrowRight, CalendarClock, Check, Download, FolderOpen, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createProjectsBackupZip } from "@/features/export/projectsBackupZip";
import { downloadBlob } from "@/features/files/fileDownload";
import type { StoredInkDocument } from "@/lib/file-operations";
import {
  getLegacySiteCountdown,
  NEW_INKPAD_HOST,
  NEW_INKPAD_URL,
} from "@/lib/domain-migration";
import { cn } from "@/lib/utils";

export { isLegacyShadowboxHost, NEW_INKPAD_URL } from "@/lib/domain-migration";

interface DomainMigrationDialogProps {
  open: boolean;
  projects: StoredInkDocument[];
  onOpenChange: (open: boolean) => void;
  onOpenProjectManager: () => void;
  /** Opt out of the dialog auto-opening on future visits. */
  onDontShowAgain: () => void;
  /** A backup ZIP downloaded; the caller can stop auto-opening the dialog. */
  onExported?: () => void;
}

// Three button tiers keep the hierarchy readable: primary (accent fill) for the
// one next step, secondary (same shape, neutral tint) for supporting actions,
// ghost for the footer. The tint is mixed from the text color so it reads in
// light, dark, and high-contrast themes alike; high contrast also gets a border.
const secondaryButtonClass =
  "w-full bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)] text-text-emphasis hover:bg-[color-mix(in_srgb,var(--text-primary)_16%,transparent)] hover:text-text-emphasis [.high-contrast_&]:border [.high-contrast_&]:border-border-color sm:w-auto";

const inlineLinkClass =
  "rounded-sm font-medium text-text-emphasis underline decoration-[color-mix(in_srgb,currentColor_40%,transparent)] underline-offset-[3px] transition-colors hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function DomainMigrationDialog({
  open,
  projects,
  onOpenChange,
  onOpenProjectManager,
  onDontShowAgain,
  onExported,
}: DomainMigrationDialogProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [hasExported, setHasExported] = useState(false);
  const projectCount = projects.length;
  const hasProjects = projectCount > 0;
  // Once the backup is downloaded (or there is nothing to back up), the new
  // site becomes the primary action.
  const isReadyToMove = hasExported || !hasProjects;
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  const newSiteLinkRef = useRef<HTMLAnchorElement>(null);

  // The export button becomes secondary after a successful download, so hand
  // focus to the next step instead of letting it fall back to the dialog.
  useEffect(() => {
    if (hasExported) newSiteLinkRef.current?.focus();
  }, [hasExported]);

  const handleExportAll = async () => {
    if (!hasProjects || isExporting) return;
    setIsExporting(true);
    try {
      const { blob, filename, count } = await createProjectsBackupZip(projects);
      downloadBlob(blob, filename);
      setHasExported(true);
      onExported?.();
      toast.success(
        count === 1
          ? "Exported 1 project as a backup ZIP."
          : `Exported ${count} projects as a backup ZIP.`,
      );
    } catch {
      toast.error("Could not export your projects. Try opening the project manager to export them individually.");
    } finally {
      setIsExporting(false);
    }
  };

  const countdown = getLegacySiteCountdown();

  const goToNewSite = (
    <Button
      asChild
      variant={isReadyToMove ? "default" : "ghost"}
      className={isReadyToMove ? "w-full sm:w-auto" : secondaryButtonClass}
    >
      <a ref={newSiteLinkRef} href={NEW_INKPAD_URL}>
        Go to {NEW_INKPAD_HOST}
        <ArrowRight aria-hidden="true" />
      </a>
    </Button>
  );

  const openProjectManager = (
    <Button type="button" variant="ghost" onClick={onOpenProjectManager} className={secondaryButtonClass}>
      <FolderOpen aria-hidden="true" />
      Open project manager
    </Button>
  );

  const newSiteLink = (
    <a href={NEW_INKPAD_URL} className={inlineLinkClass}>
      {NEW_INKPAD_HOST}
    </a>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="gap-0 border-border-color bg-panel-bg p-0 text-text-primary sm:max-w-[30rem]"
        onOpenAutoFocus={(event) => {
          // Land on the primary action, not the first link in reading order.
          const target = hasProjects ? exportButtonRef.current : newSiteLinkRef.current;
          if (!target) return;
          event.preventDefault();
          target.focus();
        }}
      >
        <DialogHeader className="space-y-0 px-6 pb-5 pt-6 text-left">
          {/* Only the title needs to clear the close button. */}
          <DialogTitle className="pr-10 text-lg leading-snug text-text-emphasis">
            InkPad has moved
          </DialogTitle>
          <DialogDescription className="!mt-2 text-pretty text-[0.9375rem] leading-relaxed text-text-primary">
            {hasProjects ? (
              <>
                InkPad now lives at {newSiteLink}. Your projects are connected to this old URL, and
                they won&apos;t move over on their own. Please back up your projects! You can import
                them again at the new site.
              </>
            ) : (
              <>
                InkPad now lives at {newSiteLink}, so start your next story there. Anything you save
                on this old URL will be lost to the ether when it closes, unless you back it up.
              </>
            )}
          </DialogDescription>
          <ShutdownCountdown {...countdown} />
          {!hasProjects && (
            <div className="!mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
              {goToNewSite}
              {openProjectManager}
            </div>
          )}
        </DialogHeader>

        {hasProjects && (
          <ol className="border-t border-border-color px-6" aria-label="Move your projects">
            <li className="grid grid-cols-[1.5rem_1fr] gap-x-3 py-4">
              <StepMarker step={1} done={hasExported} />
              <div className="min-w-0 space-y-3">
                <div>
                  <p className="text-sm font-medium text-text-emphasis">Back up your projects</p>
                  <p className="mt-0.5 text-sm text-text-secondary">
                    {hasExported
                      ? "Saved to your downloads folder as a ZIP."
                      : "Downloads every saved project as .inkpad files in one ZIP."}
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <Button
                    ref={exportButtonRef}
                    type="button"
                    variant={hasExported ? "ghost" : "default"}
                    onClick={handleExportAll}
                    disabled={isExporting}
                    aria-busy={isExporting}
                    className={hasExported ? secondaryButtonClass : "w-full sm:w-auto"}
                  >
                    {isExporting ? (
                      <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    ) : (
                      <Download aria-hidden="true" />
                    )}
                    {isExporting
                      ? "Preparing ZIP…"
                      : hasExported
                        ? "Download again"
                        : projectCount === 1
                          ? "Export 1 project"
                          : `Export all ${projectCount} projects`}
                  </Button>
                  {openProjectManager}
                </div>
              </div>
            </li>
            <li className="grid grid-cols-[1.5rem_1fr] gap-x-3 border-t border-border-color py-4">
              <StepMarker step={2} done={false} />
              <div className="min-w-0 space-y-3">
                <div>
                  <p className="text-sm font-medium text-text-emphasis">Open them on the new site</p>
                  <p className="mt-0.5 text-sm text-text-secondary">
                    Unzip the backup, then use <span className="text-text-primary">Open</span> in InkPad
                    to load each{" "}
                    <code className="rounded-sm bg-editor-bg px-1 py-px font-mono text-[0.8125rem] text-text-primary">
                      .inkpad
                    </code>{" "}
                    file.
                  </p>
                </div>
                {goToNewSite}
              </div>
            </li>
          </ol>
        )}

        <DialogFooter className="flex-col gap-2 border-t border-border-color px-6 py-3 sm:flex-row sm:items-center sm:justify-between sm:space-x-0">
          {/* Already suppressed after an export, so the opt-out would be noise. */}
          {!hasExported && (
            <button
              type="button"
              onClick={onDontShowAgain}
              className="order-last -mx-1 self-center whitespace-nowrap rounded-sm px-1 py-1 text-[0.8125rem] text-text-secondary transition-colors hover:text-text-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-panel-bg sm:order-first sm:self-auto"
            >
              Don&apos;t show again
            </button>
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="w-full text-text-primary hover:bg-editor-bg hover:text-text-emphasis sm:ml-auto sm:w-auto"
          >
            {/* After an export the dialog no longer auto-opens, so don't promise a reminder. */}
            {hasExported ? "Close" : "Remind me tomorrow"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ShutdownCountdown({ dateLabel, daysLeft }: { dateLabel: string; daysLeft: number }) {
  const remaining =
    daysLeft > 1 ? `${daysLeft} days left` : daysLeft === 1 ? "1 day left" : daysLeft === 0 ? "closes today" : null;

  return (
    <p className="!mt-3 flex items-start gap-2 text-sm text-text-secondary">
      <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        {daysLeft >= 0 ? "This site closes on " : "This site was scheduled to close on "}
        <span className="whitespace-nowrap text-text-emphasis">{dateLabel}</span>
        {remaining && (
          <>
            <span aria-hidden="true"> · </span>
            <span className="sr-only">, </span>
            <span className="whitespace-nowrap font-medium tabular-nums text-text-emphasis">{remaining}</span>
          </>
        )}
      </span>
    </p>
  );
}

function StepMarker({ step, done }: { step: number; done: boolean }) {
  return (
    <span
      className={cn(
        "-mt-0.5 flex h-6 w-6 items-center justify-center rounded-full border text-xs font-medium tabular-nums transition-colors duration-200",
        done
          ? "border-[color-mix(in_srgb,var(--success)_45%,transparent)] bg-[color-mix(in_srgb,var(--success)_12%,transparent)] text-success"
          : "border-border-color text-text-secondary",
      )}
      aria-hidden="true"
    >
      {done ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : step}
    </span>
  );
}
