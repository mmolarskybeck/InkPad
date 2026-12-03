import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, ExternalLink, HardDrive, Keyboard, Play, RotateCcw, type LucideIcon } from "lucide-react";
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
import { BUG_REPORT_URL, INK_GUIDE_URL, INK_URL, INKLE_URL, LANDING_URL, PRIVACY_URL } from "@/lib/links";
import { cn } from "@/lib/utils";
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
  "rounded-sm text-accent-blue underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue";

function ExternalTextLink({
  href,
  children,
  className,
  inline = false,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  inline?: boolean;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-description={inline ? "Opens in a new tab" : undefined}
      className={cn(linkClassName, inline ? "underline" : "inline-flex min-h-9 items-center gap-1.5", className)}
    >
      {children}
      {!inline && <span className="sr-only"> (opens in a new tab)</span>}
    </a>
  );
}

function SectionHeading({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-semibold text-text-emphasis">
      <Icon className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />
      {children}
    </h2>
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

  const titleRef = useRef<HTMLHeadingElement>(null);
  const resetTriggerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const wasConfirmingReset = useRef(false);

  useEffect(() => {
    if (!open) {
      wasConfirmingReset.current = false;
      setIsConfirmingReset(false);
      return;
    }

    if (isConfirmingReset) {
      cancelRef.current?.focus();
    } else if (wasConfirmingReset.current) {
      resetTriggerRef.current?.focus();
    }
    wasConfirmingReset.current = isConfirmingReset;
  }, [open, isConfirmingReset]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus();
        }}
        onCloseAutoFocus={onCloseAutoFocus}
        className={`max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-lg border-border-color bg-panel-bg p-0 text-text-primary [&>button:last-child]:top-1.5 [&>button:last-child]:size-11 ${
          isTouchDevice ? "max-w-lg" : "max-w-md sm:max-w-2xl"
        }`}
      >
        <DialogHeader className="border-b border-border-color px-4 py-4 pr-16 text-left sm:px-6 sm:pr-16">
          <DialogTitle ref={titleRef} tabIndex={-1} className="leading-6 text-text-emphasis focus:outline-none">
            Help
          </DialogTitle>
        </DialogHeader>

        <div className="overflow-y-auto overscroll-contain px-4 sm:px-6">
          <DialogDescription className="max-w-prose py-4 text-text-secondary sm:leading-relaxed">
            <ExternalTextLink href={INK_URL} inline>ink</ExternalTextLink>
            {" is a scripting language for interactive stories, made by "}
            <ExternalTextLink href={INKLE_URL} inline>inkle</ExternalTextLink>
            {". You write plain prose and mark choices, branches, and variables with a few symbols. "}
            <ExternalTextLink href={LANDING_URL} inline>InkPad</ExternalTextLink>
            {" is an independent editor for writing and playing ink in your browser."}
          </DialogDescription>

          <div className={`grid gap-4 border-t border-border-color py-4 ${
            isTouchDevice ? "" : "sm:grid-cols-2 sm:gap-6"
          }`}>
            <div className="grid min-w-0 content-start gap-4">
              <section className="grid gap-2">
                <SectionHeading icon={BookOpen}>Learn ink</SectionHeading>
                <p className="text-sm text-text-secondary sm:leading-relaxed">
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
                      <Button ref={cancelRef} type="button" variant="secondary" onClick={() => setIsConfirmingReset(false)}>
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        aria-describedby="help-reset-tutorial-warning"
                        onClick={onResetTutorial}
                      >
                        Reset tutorial
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1">
                    {!isTutorialOpen && (
                      <Button type="button" variant="secondary" onClick={onOpenTutorial} className="gap-2">
                        <Play className="h-4 w-4" aria-hidden="true" />
                        Open tutorial
                      </Button>
                    )}
                    {hasTutorial && (
                      <Button
                        ref={resetTriggerRef}
                        type="button"
                        variant="ghost"
                        onClick={() => setIsConfirmingReset(true)}
                        className="gap-2 text-text-secondary hover:text-text-emphasis"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Reset tutorial…
                      </Button>
                    )}
                  </div>
                )}

                <ExternalTextLink
                  href={INK_GUIDE_URL}
                  className="justify-self-start text-sm font-medium"
                >
                  <span>Writing with ink: inkle's full guide</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </ExternalTextLink>
              </section>

              <section className="grid gap-2 border-t border-border-color pt-4">
                <SectionHeading icon={HardDrive}>Where your work is saved</SectionHeading>
                <p className="text-sm text-text-secondary sm:leading-relaxed">
                  Projects are saved in this browser, on this device. Nothing is uploaded, and there's no account.
                  Clearing your browser data deletes them, so use Export now and then to keep a copy on your computer.
                </p>
              </section>
            </div>

            {!isTouchDevice && (
              <section className="grid min-w-0 content-start gap-2 border-t border-border-color pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                <SectionHeading icon={Keyboard}>Keyboard shortcuts</SectionHeading>
                <dl className="grid text-sm">
                  {HELP_SHORTCUTS.map(({ label, chords }) => (
                    <div key={label} className="flex items-center justify-between gap-x-2 border-b border-border-color py-1 last:border-b-0">
                      <dt>{label}</dt>
                      <dd className="flex shrink-0 items-center gap-1 text-xs text-text-secondary">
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
              </section>
            )}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-x-4 border-t border-border-color py-2 text-xs">
            <nav aria-label="About InkPad" className="flex flex-wrap items-center gap-x-3">
              <ExternalTextLink href={LANDING_URL}>About InkPad</ExternalTextLink>
              <ExternalTextLink href={PRIVACY_URL}>Privacy</ExternalTextLink>
              <ExternalTextLink href={BUG_REPORT_URL}>Report a problem</ExternalTextLink>
            </nav>
            <span className="leading-6 text-text-secondary">InkPad v{__APP_VERSION__}</span>
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
