import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download, FileCode, FileText, FolderArchive, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_HTML_EXPORT_APPEARANCE,
  type HtmlExportFont,
  type HtmlExportOptions,
  type HtmlExportRequest,
  type HtmlExportTheme,
  type StoryHtmlExportResult,
} from "@/features/export/html-export-options";
import type { StoryMetadata, ThemeName } from "@/lib/tag-interpreter";
import { replaceFilenameExtension } from "@/lib/filename-utils";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { HtmlExportAppearancePreview } from "./html-export-appearance-preview";

function capTheme(theme: ThemeName): string {
  if (theme === "high-contrast") return "High contrast";
  return theme.charAt(0).toUpperCase() + theme.slice(1);
}

const FIELD_CLASS = "h-9 border-border-color bg-editor-bg text-[0.875rem] text-text-emphasis";
const LABEL_CLASS = "text-[0.875rem] font-medium text-text-emphasis";

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded border border-border-color/60 bg-editor-bg px-1 py-px font-mono text-[0.6875rem] text-text-primary">
      {children}
    </code>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-text-emphasis">{title}</h3>
      {children}
    </section>
  );
}

function Hint({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className="text-[0.75rem] leading-5 text-text-secondary">
      {children}
    </p>
  );
}

interface ToggleRowProps {
  id: string;
  label: string;
  description: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

function ToggleRow({ id, label, description, checked, onCheckedChange }: ToggleRowProps) {
  const descriptionId = `${id}-description`;
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0 flex-1">
        <Label htmlFor={id} className={`cursor-pointer ${LABEL_CLASS}`}>
          {label}
        </Label>
        <p id={descriptionId} className="mt-0.5 text-[0.8125rem] leading-5 text-text-secondary">
          {description}
        </p>
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-describedby={descriptionId}
        className="mt-0.5"
      />
    </div>
  );
}

interface PlayableHtmlExportDialogProps {
  open: boolean;
  metadata: StoryMetadata;
  savedOptions?: HtmlExportOptions;
  storyTypeface: HtmlExportFont;
  resolvedTheme: ThemeName;
  resolvedFromSystem: boolean;
  filename: string;
  isExporting?: boolean;
  onOpenChange: (open: boolean) => void;
  onExport: (request: HtmlExportRequest) => StoryHtmlExportResult | Promise<StoryHtmlExportResult>;
  onSetFileTheme: (theme: HtmlExportTheme) => void;
  onStoryTypefaceChange: (font: HtmlExportFont) => void;
}

export function PlayableHtmlExportDialog({
  open,
  metadata,
  savedOptions,
  storyTypeface,
  resolvedTheme,
  resolvedFromSystem,
  filename,
  isExporting = false,
  onOpenChange,
  onExport,
  onSetFileTheme,
  onStoryTypefaceChange,
}: PlayableHtmlExportDialogProps) {
  const [options, setOptions] = useState<HtmlExportOptions>(() => ({
    title: metadata.title,
    author: metadata.author ?? "",
    ...DEFAULT_HTML_EXPORT_APPEARANCE,
  }));
  const [rememberChoices, setRememberChoices] = useState(true);
  const [exportError, setExportError] = useState<string | null>(null);
  const [localFileTheme, setLocalFileTheme] = useState<ThemeName | null>(metadata.theme);
  const wasOpenRef = useRef(false);
  const defaultThemeRef = useRef<ThemeName>(metadata.theme ?? resolvedTheme);
  const contentRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (exportError && bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [exportError]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    const defaultTheme = metadata.theme ?? resolvedTheme;
    defaultThemeRef.current = defaultTheme;
    setLocalFileTheme(metadata.theme);
    setOptions({
      title: savedOptions?.title ?? metadata.title,
      author: savedOptions?.author ?? metadata.author ?? "",
      theme: defaultTheme,
      font: storyTypeface,
      includeReadme: savedOptions?.includeReadme ?? DEFAULT_HTML_EXPORT_APPEARANCE.includeReadme,
      includeSource: savedOptions?.includeSource ?? DEFAULT_HTML_EXPORT_APPEARANCE.includeSource,
    });
    setRememberChoices(true);
    setExportError(null);
  }, [metadata.author, metadata.theme, metadata.title, open, resolvedTheme, savedOptions, storyTypeface]);

  const update = (patch: Partial<HtmlExportOptions>) =>
    setOptions((current) => ({ ...current, ...patch }));

  const handleExport = async () => {
    if (isExporting) return;
    setExportError(null);
    let result: StoryHtmlExportResult;
    try {
      result = await onExport({
        ...options,
        title: options.title.trim() || "Untitled Story",
        author: options.author.trim(),
        rememberChoices,
      });
    } catch (error) {
      setExportError(`Could not create the ZIP: ${error instanceof Error ? error.message : "An unexpected error occurred."} Check the story and available browser storage, then try again.`);
      return;
    }
    if (!result.ok) {
      setExportError(`Could not create the ZIP: ${result.message || "An unexpected error occurred."} Check the story and available browser storage, then try again.`);
      return;
    }
    toast.success("ZIP download started", {
      description: "Unzip and open index.html to play.",
      duration: 5000,
    });
    onOpenChange(false);
  };

  const defaultTheme = defaultThemeRef.current;
  const themeMatchesFile = localFileTheme !== null && options.theme === localFileTheme;
  const themeIsDefault = options.theme === defaultTheme;
  const showSetFileTheme = !themeIsDefault && options.theme !== localFileTheme;
  const zipFilename = replaceFilenameExtension(filename, ".zip");

  const themeName = capTheme(options.theme);
  let themeStatusText: ReactNode;
  if (themeMatchesFile) {
    themeStatusText = (
      <>
        Export will use {themeName} from <Code># theme:</Code> in this ink file.
      </>
    );
  } else if (themeIsDefault && localFileTheme === null) {
    themeStatusText = resolvedFromSystem ? (
      <>
        No <Code># theme:</Code> tag. Using your system theme ({themeName}).
      </>
    ) : (
      <>
        No <Code># theme:</Code> tag. Using the current preview theme ({themeName}).
      </>
    );
  } else if (localFileTheme !== null) {
    themeStatusText = (
      <>
        Export will use {themeName}. The file&apos;s <Code># theme:</Code> tag stays{" "}
        {capTheme(localFileTheme)} unless you update it.
      </>
    );
  } else {
    themeStatusText = (
      <>
        Export will use {themeName}. This file has no <Code># theme:</Code> tag.
      </>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={contentRef}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          contentRef.current?.focus();
        }}
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-[49rem] flex-col gap-0 overflow-clip rounded-lg border-border-color bg-panel-bg p-0 text-text-primary"
      >
        <DialogHeader className="shrink-0 space-y-1 border-b border-border-color/60 px-4 pb-3 pr-14 pt-4 text-left sm:px-6 sm:pb-4 sm:pr-16 sm:pt-5">
          <DialogTitle className="text-[1.0625rem] font-semibold tracking-tight text-text-emphasis">
            Export playable HTML
          </DialogTitle>
          <DialogDescription className="max-w-[65ch] text-[0.8125rem] text-text-secondary">
            Download a playable version of your story to share, publish online, or open in a browser.
            No internet connection is required to play.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void handleExport();
          }}
        >
          <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
            {exportError && (
              <p role="alert" className="mb-4 rounded-md border border-error/50 bg-error/10 px-3 py-2 text-[0.8125rem] leading-5 text-text-emphasis">
                {exportError}
              </p>
            )}
            <div className="grid gap-6 min-[700px]:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-5">
                <Section title="Details">
                  <div className="grid gap-3 min-[380px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="html-export-title" className={LABEL_CLASS}>
                        Story title
                      </Label>
                      <Input
                        id="html-export-title"
                        value={options.title}
                        placeholder="Untitled Story"
                        onChange={(event) => update({ title: event.target.value })}
                        className={FIELD_CLASS}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="html-export-author" className={LABEL_CLASS}>
                        Author
                      </Label>
                      <Input
                        id="html-export-author"
                        value={options.author}
                        placeholder="No byline"
                        onChange={(event) => update({ author: event.target.value })}
                        className={FIELD_CLASS}
                      />
                    </div>
                  </div>
                  <Hint>Shown on the exported page only.</Hint>
                </Section>

                <Section title="Appearance">
                  <div className="grid gap-3 min-[380px]:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="html-export-theme" className={LABEL_CLASS}>
                        Theme
                      </Label>
                      <Select
                        value={options.theme}
                        onValueChange={(theme) => update({ theme: theme as HtmlExportTheme })}
                      >
                        <SelectTrigger
                          id="html-export-theme"
                          aria-label="HTML export theme"
                          aria-describedby="html-export-theme-status"
                          className={FIELD_CLASS}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="border-border-color bg-panel-bg">
                          <SelectItem value="light">Light</SelectItem>
                          <SelectItem value="dark">Dark</SelectItem>
                          <SelectItem value="sepia">Sepia</SelectItem>
                          <SelectItem value="high-contrast">High contrast</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="html-export-font" className={LABEL_CLASS}>
                        Story typeface
                      </Label>
                      <Select
                        value={options.font}
                        onValueChange={(font) => {
                          const nextFont = font as HtmlExportFont;
                          update({ font: nextFont });
                          onStoryTypefaceChange(nextFont);
                        }}
                      >
                        <SelectTrigger
                          id="html-export-font"
                          aria-label="HTML export typeface"
                          aria-describedby="html-export-font-hint"
                          className={FIELD_CLASS}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="border-border-color bg-panel-bg">
                          <SelectItem value="serif">Serif</SelectItem>
                          <SelectItem value="sans">Sans</SelectItem>
                          <SelectItem value="mono">Mono</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <Hint id="html-export-theme-status">{themeStatusText}</Hint>
                    {showSetFileTheme && (
                      <button
                        type="button"
                        onClick={() => {
                          onSetFileTheme(options.theme);
                          setLocalFileTheme(options.theme);
                        }}
                        className="self-start rounded-md border border-border-color px-2.5 py-1 text-[0.75rem] font-medium text-text-primary transition-colors hover:bg-editor-bg hover:text-text-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-panel-bg active:scale-[0.98]"
                      >
                        Set file theme to {themeName}
                      </button>
                    )}
                    <Hint id="html-export-font-hint">
                      Changes here also update your story typeface in Settings. Web fonts have system font fallbacks for offline play.
                    </Hint>
                  </div>
                </Section>

                <HtmlExportAppearancePreview
                  title={options.title}
                  author={options.author}
                  theme={options.theme}
                  font={options.font}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-5 border-t border-border-color/60 pt-5 min-[700px]:border-l min-[700px]:border-t-0 min-[700px]:pl-6 min-[700px]:pt-0">
                <Section title="Include in ZIP">
                  <div className="flex flex-col gap-4">
                    <ToggleRow
                      id="include-readme-switch"
                      label="Author guide"
                      description="Instructions for publishing and customizing your story."
                      checked={options.includeReadme}
                      onCheckedChange={(includeReadme) => update({ includeReadme })}
                    />
                    <ToggleRow
                      id="include-source-switch"
                      label="Editable project source"
                      description={
                        <>
                          Reopen the project in InkPad.
                          Anyone with the ZIP can read the full source, including comments and
                          unpublished content.
                        </>
                      }
                      checked={options.includeSource}
                      onCheckedChange={(includeSource) => update({ includeSource })}
                    />
                  </div>
                </Section>

                <Section title="ZIP contents">
                  <ul aria-live="polite" aria-relevant="additions removals" className="divide-y divide-border-color/60 rounded-md border border-border-color/60 bg-editor-bg">
                    <li className="flex flex-wrap items-center gap-x-2 px-3 py-2 text-xs">
                      <FileCode aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
                      <code className="font-mono text-text-emphasis">index.html</code>
                      <span className="ml-auto text-text-secondary">Playable story</span>
                    </li>
                    {options.includeReadme && (
                      <li className="flex flex-wrap items-center gap-x-2 px-3 py-2 text-xs">
                        <FileText aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
                        <code className="font-mono text-text-emphasis">README.html</code>
                        <span className="ml-auto text-text-secondary">Author guide</span>
                      </li>
                    )}
                    {options.includeSource && (
                      <li className="flex flex-wrap items-center gap-x-2 px-3 py-2 text-xs">
                        <FolderArchive aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
                        <code className="font-mono text-text-emphasis">source.inkpad</code>
                        <span className="ml-auto text-text-secondary">Editable project</span>
                      </li>
                    )}
                  </ul>
                </Section>
                <div className="border-t border-border-color/60 pt-4">
                  <ToggleRow
                    id="remember-export-switch"
                    label="Remember these choices"
                    description="Reuse these settings for this story’s next export."
                    checked={rememberChoices}
                    onCheckedChange={setRememberChoices}
                  />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="shrink-0 flex-row flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border-color/60 px-4 py-3 sm:justify-between sm:space-x-0 sm:px-6">
            <p title={zipFilename} className="min-w-0 flex-[1_1_12rem] truncate text-[0.75rem] leading-5 text-text-secondary">
              Downloads as <Code>{zipFilename}</Code>
            </p>
            <div className="ml-auto flex shrink-0 justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="text-text-primary hover:text-text-emphasis"
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isExporting} aria-live="polite">
                {isExporting ? <Loader2 className="animate-spin" /> : <Download />}
                {isExporting ? "Preparing…" : "Download ZIP"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
