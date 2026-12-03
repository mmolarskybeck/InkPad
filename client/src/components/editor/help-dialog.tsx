import { Fragment, useEffect, useState, type ReactNode } from "react";
import { BookOpen, ExternalLink, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Shortcut } from "@/components/ui/kbd";
import { useMediaQuery } from "@/hooks/use-media-query";
import { HELP_SHORTCUTS } from "@/lib/app-shortcuts";
import { BUG_REPORT_URL, INK_GUIDE_URL, LANDING_URL, PRIVACY_URL } from "@/lib/links";
import { TUTORIAL_NAME } from "@/data/tutorial-story";

/** Touch-first devices rarely have a keyboard attached, so shortcuts are noise there. */
export const TOUCH_DEVICE_QUERY = "(hover: none) and (pointer: coarse)";

interface HelpDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  isTutorialOpen: boolean;
  hasTutorial: boolean;
  onOpenTutorial: () => void;
  onResetTutorial: () => void;
}

const linkClassName =
  "inline-flex items-center gap-1 rounded-sm text-accent-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue";

function ExternalTextLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className ?? linkClassName}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2 border-t border-border-color pt-4">
      <h3 className="text-sm font-semibold text-text-emphasis">{title}</h3>
      {children}
    </section>
  );
}

export function HelpDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
  isTutorialOpen,
  hasTutorial,
  onOpenTutorial,
  onResetTutorial,
}: HelpDialogProps) {
  const isTouchDevice = useMediaQuery(TOUCH_DEVICE_QUERY);
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);

  useEffect(() => {
    if (!open) setIsConfirmingReset(false);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md gap-4 overflow-y-auto rounded-lg border-border-color bg-panel-bg p-5 text-text-primary"
      >
        <DialogHeader className="pr-10 text-left">
          <DialogTitle className="text-text-emphasis">Help</DialogTitle>
          <DialogDescription className="text-sm text-text-secondary">
            ink is a scripting language for interactive stories, made by inkle. You write plain prose and mark
            choices, branches, and variables with a few symbols. InkPad is an independent editor for writing and
            playing ink in your browser.
          </DialogDescription>
        </DialogHeader>

        <Section title="Learn ink">
          <p className="text-sm text-text-secondary">
            {isTutorialOpen
              ? `You're in the tutorial, ${TUTORIAL_NAME}. Play it, then try the edits marked TRY in its comments.`
              : `${TUTORIAL_NAME} is a short story that teaches the basics. Play it, then try the edits marked TRY in its comments.`}
          </p>

          {isConfirmingReset ? (
            <div className="grid gap-2 rounded-md border border-border-color bg-editor-bg p-3">
              <p className="text-sm" id="help-reset-tutorial-warning">
                Replace your copy of the tutorial with the original? Your edits to it will be lost.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  aria-describedby="help-reset-tutorial-warning"
                  onClick={onResetTutorial}
                >
                  Reset tutorial
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setIsConfirmingReset(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {!isTutorialOpen && (
                <Button type="button" variant="secondary" onClick={onOpenTutorial} className="gap-2">
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Open tutorial
                </Button>
              )}
              {hasTutorial && (
                <Button
                  type="button"
                  variant={isTutorialOpen ? "secondary" : "ghost"}
                  onClick={() => setIsConfirmingReset(true)}
                  className={isTutorialOpen ? "gap-2" : "gap-2 text-text-secondary hover:text-text-emphasis"}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Reset tutorial…
                </Button>
              )}
            </div>
          )}

          <ExternalTextLink
            href={INK_GUIDE_URL}
            className={`${linkClassName} min-h-10 text-sm font-medium`}
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Writing with ink: inkle's full guide
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </ExternalTextLink>
        </Section>

        <Section title="Where your work is saved">
          <p className="text-sm text-text-secondary">
            Projects are saved in this browser, on this device. Nothing is uploaded, and there's no account.
            Clearing your browser data deletes them, so use Export now and then to keep a copy on your computer.
          </p>
        </Section>

        {!isTouchDevice && (
          <Section title="Keyboard shortcuts">
            <dl className="grid gap-1.5 text-sm">
              {HELP_SHORTCUTS.map(({ label, chords }) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <dt>{label}</dt>
                  <dd className="flex items-center gap-1.5 text-xs text-text-secondary">
                    {chords.map((keys, index) => (
                      <Fragment key={keys.join("+")}>
                        {index > 0 && <span>or</span>}
                        <Shortcut keys={keys} />
                      </Fragment>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </Section>
        )}

        <footer className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border-color pt-4 text-[0.75rem]">
          <span className="font-mono text-text-secondary">InkPad v{__APP_VERSION__}</span>
          <nav aria-label="About InkPad" className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <ExternalTextLink href={LANDING_URL}>About InkPad</ExternalTextLink>
            <span aria-hidden="true" className="text-text-secondary">·</span>
            <ExternalTextLink href={PRIVACY_URL}>Privacy</ExternalTextLink>
            <span aria-hidden="true" className="text-text-secondary">·</span>
            <ExternalTextLink href={BUG_REPORT_URL}>Report a problem</ExternalTextLink>
          </nav>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
