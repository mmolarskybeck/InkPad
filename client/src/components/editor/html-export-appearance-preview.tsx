import { useState, type CSSProperties } from "react";
import { ChevronDown } from "lucide-react";
import {
  HTML_EXPORT_FONTS,
  HTML_EXPORT_THEMES,
  type HtmlExportOptions,
} from "@/features/export/html-export-options";
import { useMediaQuery } from "@/hooks/use-media-query";
import storyTemplate from "../../../public/templates/story-template.html?raw";

// Read only custom properties from the export template. The sample gets its own layout.
function templateProperties(selector: string) {
  const block = storyTemplate.split(`${selector} {`)[1]?.split("}")[0] ?? "";
  return Object.fromEntries(
    Array.from(block.matchAll(/(--[\w-]+):\s*([^;]+);/g), ([, name, value]) => [name, value.trim()]),
  );
}

const baseAppearance = templateProperties(":root");
const themeAppearance = Object.fromEntries(
  HTML_EXPORT_THEMES.map((theme) => [theme, templateProperties(`body.theme-${theme}`)]),
);
const fontAppearance = Object.fromEntries(
  HTML_EXPORT_FONTS.map((font) => [font, templateProperties(`body.font-${font}`)]),
);

type AppearancePreviewProps = Pick<HtmlExportOptions, "title" | "author" | "theme" | "font">;

export function HtmlExportAppearancePreview({ title, author, theme, font }: AppearancePreviewProps) {
  const wide = useMediaQuery("(min-width: 700px)");
  const [expanded, setExpanded] = useState(false);
  const showSample = wide || expanded;
  const byline = author.trim();

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-text-emphasis">
        {wide ? "Appearance preview" : (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="html-export-appearance-sample"
            className="flex min-h-9 w-full items-center justify-between gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setExpanded((current) => !current)}
          >
            Appearance preview
            <ChevronDown aria-hidden="true" className={expanded ? "size-4 rotate-180" : "size-4"} />
          </button>
        )}
      </h3>
      <div id="html-export-appearance-sample" hidden={!showSample}>
        {showSample && (
          <div
            role="group"
            aria-label="Sample story appearance"
            className="space-y-2 rounded-md border border-border-color bg-[var(--page-color)] px-4 py-3 text-sm leading-5 text-[var(--text-color)]"
            style={{
              ...baseAppearance,
              ...themeAppearance[theme],
              ...fontAppearance[font],
              fontFamily: "var(--story-font)",
            } as CSSProperties}
          >
            <div className="border-b border-[var(--rule-color)] pb-2">
              <p className="truncate text-[1.3125rem] font-semibold leading-tight tracking-[var(--story-title-tracking)]">
                {title.trim() || "Untitled Story"}
              </p>
              {byline && (
                <p className="mt-0.5 truncate text-xs text-[var(--muted-color)]">by {byline}</p>
              )}
            </div>
            <p>A gate opens to the garden.</p>
            <p className="flex gap-2 border-y border-[var(--rule-color)] py-1 text-[var(--choice-color)]">
              <span aria-hidden="true" className="text-[var(--accent-color)]">→</span>
              Follow the path
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
