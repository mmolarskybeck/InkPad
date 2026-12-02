import { FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type FileActionMode = "duplicate-project" | "rename" | "add-file";

interface FileActionDialogProps {
  mode: FileActionMode | null;
  initialName: string;
  extension?: ".ink" | ".inkpad";
  onOpenChange: (open: boolean) => void;
  onConfirm: (name: string) => void | Promise<void>;
}

const actionCopy = {
  "duplicate-project": {
    title: "Duplicate project",
    description: "Create a separate copy of this project and all its files in your browser.",
    label: "Project name",
    confirm: "Duplicate project",
  },
  rename: {
    title: "Rename File",
    description: "Change the local file name without changing the story title.",
    label: "File name",
    confirm: "Rename",
  },
  "add-file": {
    title: "Add Ink File",
    description: "Create a project-relative path for INCLUDE, like chapters/opening.ink.",
    label: "Project path",
    confirm: "Add file",
  },
} satisfies Record<FileActionMode, {
  title: string;
  description: string;
  label: string;
  confirm: string;
}>;

export function FileActionDialog({
  mode,
  initialName,
  extension = ".ink",
  onOpenChange,
  onConfirm,
}: FileActionDialogProps) {
  const [draftName, setDraftName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement>(null);
  const isOpen = mode !== null;
  const isDuplicate = mode === "duplicate-project";
  const copy = actionCopy[mode ?? "duplicate-project"];

  useEffect(() => {
    if (!isOpen) return;

    setDraftName(isDuplicate ? initialName : initialName.trim().replace(/\.(?:inkpad|ink)$/i, ""));
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
  }, [initialName, isDuplicate, isOpen]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await onConfirm(draftName);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="bg-panel-bg border-border-color text-text-primary">
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle className="text-text-emphasis">{copy.title}</DialogTitle>
            <DialogDescription className="text-text-secondary">
              {copy.description}
              {isDuplicate && extension === ".ink" && " The copied Ink file follows the new project name."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="file-action-name" className="text-text-emphasis">
              {copy.label}
            </Label>
            <div className="flex min-w-0 items-stretch">
              <Input
                ref={inputRef}
                id="file-action-name"
                value={draftName}
                onChange={(event) => setDraftName(isDuplicate ? event.target.value : event.target.value.replace(/\.(?:inkpad|ink)$/i, ""))}
                className={`min-w-0 border-border-color bg-editor-bg text-text-emphasis focus-visible:z-10 ${isDuplicate ? "" : "rounded-r-none"}`}
              />
              {!isDuplicate && (
                <span
                  aria-hidden="true"
                  className="flex items-center rounded-r-md border border-l-0 border-border-color bg-muted px-3 font-mono text-[0.8125rem] text-text-secondary"
                >
                  {extension}
                </span>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isDuplicate && !draftName.trim()} className="bg-success text-editor-bg hover:brightness-110">
              {copy.confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
