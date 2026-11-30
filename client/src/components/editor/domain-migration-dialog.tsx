import { useState } from "react";
import { ArrowRight, Download, FolderOpen, Loader2 } from "lucide-react";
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

export const NEW_INKPAD_URL = "https://inkpad.moretta.dev/";
export const MIGRATION_NOTICE_SESSION_KEY = "inkpad:migration-notice-dismissed";

export function isLegacyShadowboxHost(hostname?: string): boolean {
  const host = (
    hostname
    ?? (typeof window !== "undefined" ? window.location.hostname : "")
  ).toLowerCase();

  return host === "shadowbox.games" || host.endsWith(".shadowbox.games");
}

interface DomainMigrationDialogProps {
  open: boolean;
  projects: StoredInkDocument[];
  onOpenChange: (open: boolean) => void;
  onOpenProjectManager: () => void;
}

export function DomainMigrationDialog({
  open,
  projects,
  onOpenChange,
  onOpenProjectManager,
}: DomainMigrationDialogProps) {
  const [isExporting, setIsExporting] = useState(false);
  const projectCount = projects.length;

  const handleExportAll = async () => {
    if (projectCount === 0 || isExporting) return;
    setIsExporting(true);
    try {
      const { blob, filename, count } = await createProjectsBackupZip(projects);
      downloadBlob(blob, filename);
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-panel-bg border-border-color text-text-primary sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>InkPad has moved to inkpad.moretta.dev</DialogTitle>
          <DialogDescription className="space-y-2 pt-1 text-text-secondary">
            <span className="block">
              InkPad is migrating from <strong className="text-text-primary">inkpad.shadowbox.games</strong> to{" "}
              <strong className="text-text-primary">inkpad.moretta.dev</strong> under Moretta Studios.
            </span>
            <span className="block">
              Because InkPad stores your stories locally in your browser, projects saved on this domain
              won&apos;t transfer automatically. Back up your work here, then open the{" "}
              <code className="rounded bg-editor-bg px-1 py-0.5 text-xs text-text-primary">.inkpad</code>{" "}
              files on the new site.
            </span>
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2 py-2">
          {projectCount > 0 && (
            <Button
              type="button"
              onClick={handleExportAll}
              disabled={isExporting}
              className="w-full justify-center bg-accent-primary text-editor-bg hover:brightness-110"
            >
              {isExporting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              {isExporting
                ? "Preparing backup ZIP…"
                : projectCount === 1
                  ? "Export 1 project (.zip)"
                  : `Export all ${projectCount} projects (.zip)`}
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={onOpenProjectManager}
            className="w-full justify-center border-border-color bg-editor-bg text-text-primary hover:bg-panel-bg"
          >
            <FolderOpen className="mr-2 h-4 w-4" aria-hidden="true" />
            Open project manager
          </Button>
        </div>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between sm:space-x-0">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="text-text-secondary hover:text-text-primary"
          >
            Stay here for now
          </Button>
          <Button
            asChild
            variant={projectCount > 0 ? "secondary" : "default"}
            className={
              projectCount > 0
                ? undefined
                : "bg-accent-primary text-editor-bg hover:brightness-110"
            }
          >
            <a href={NEW_INKPAD_URL}>
              Go to inkpad.moretta.dev
              <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
