import { lazy, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";

interface DialogOpenProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function lazyDialog<Props extends DialogOpenProps>(
  load: () => Promise<ComponentType<Props>>,
  errorTitle: string,
) {
  return lazy<ComponentType<Props>>(async () => {
    try {
      return { default: await load() };
    } catch {
      return {
        default: ({ open, onOpenChange }: Props) => (
          <DialogLoadError open={open} onOpenChange={onOpenChange} title={errorTitle} />
        ),
      };
    }
  });
}

function DialogLoadError({
  open,
  onOpenChange,
  title,
}: DialogOpenProps & { title: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          You can keep working in the editor. Reload InkPad when you’re ready to try again.
        </DialogDescription>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Back to editor</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
