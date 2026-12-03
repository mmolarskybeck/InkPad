import type { ThemeName } from "@/lib/tag-interpreter";

export const HTML_EXPORT_THEMES = [
  "light",
  "dark",
  "sepia",
  "high-contrast",
] as const;

export const HTML_EXPORT_FONTS = ["sans", "serif", "mono"] as const;

export type HtmlExportTheme = ThemeName;
export type HtmlExportFont = (typeof HTML_EXPORT_FONTS)[number];
export type HtmlExportFormat = "html" | "zip";

export interface HtmlExportOptions {
  title: string;
  author: string;
  theme: HtmlExportTheme;
  font: HtmlExportFont;
  includeReadme: boolean;
  /** Adds the editable .inkpad project next to index.html. Off by default: it exposes comments and unpublished content. */
  includeSource: boolean;
}

export interface HtmlExportRequest extends HtmlExportOptions {
  format: HtmlExportFormat;
  rememberChoices: boolean;
}

export type StoryHtmlExportResult =
  | { ok: true; filename: string; includedFiles: string[] }
  | { ok: false; message: string; error: unknown };

export const DEFAULT_HTML_EXPORT_APPEARANCE = {
  theme: "light",
  font: "serif",
  includeReadme: false,
  includeSource: false,
} satisfies Pick<HtmlExportOptions, "theme" | "font" | "includeReadme" | "includeSource">;
