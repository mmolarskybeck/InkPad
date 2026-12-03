import { useCallback, useState } from "react";
import type { HtmlExportFormat, HtmlExportOptions, StoryHtmlExportResult } from "./html-export-options";
import type { InkCompileInput } from "@/types/worker-messages";
import { trackExportClicked } from "@/lib/analytics";
import { compileInkScript } from "@/lib/ink-compiler";

interface StoryExportSnapshot {
  source: string;
  compileInput: InkCompileInput;
  title: string;
  author: string;
  filename: string;
  createSourceBundle: () => Promise<Blob>;
}

interface UseStoryExportOptions {
  getSnapshot: () => StoryExportSnapshot;
  onError?: (message: string, error: unknown) => void;
}

export function useStoryExport({ getSnapshot, onError }: UseStoryExportOptions) {
  const [isExporting, setIsExporting] = useState(false);

  const exportInk = useCallback(async () => {
    setIsExporting(true);
    try {
      const snapshot = getSnapshot();
      trackExportClicked({ format: "ink", storyText: snapshot.source });
      const { exportInkSource } = await import("./storyExportService");
      exportInkSource({ source: snapshot.source, filename: snapshot.filename });
    } catch (error) {
      onError?.("Failed to export Ink", error);
    } finally {
      setIsExporting(false);
    }
  }, [getSnapshot, onError]);

  const exportJson = useCallback(async () => {
    setIsExporting(true);
    try {
      const snapshot = getSnapshot();
      trackExportClicked({ format: "json", storyText: snapshot.source });
      const { exportCompiledJson } = await import("./storyExportService");
      await exportCompiledJson({
        source: snapshot.compileInput,
        title: snapshot.title,
        filename: snapshot.filename,
        compileStory: compileInkScript,
      });
    } catch (error) {
      onError?.("Failed to export JSON", error);
    } finally {
      setIsExporting(false);
    }
  }, [getSnapshot, onError]);

  const exportHtml = useCallback(async (
    htmlOptions: HtmlExportOptions,
    format?: HtmlExportFormat,
  ): Promise<StoryHtmlExportResult> => {
    setIsExporting(true);
    try {
      const snapshot = getSnapshot();
      trackExportClicked({ format: "html", storyText: snapshot.source });
      const { exportStoryHtml } = await import("./storyExportService");
      const exported = await exportStoryHtml({
        source: snapshot.compileInput,
        title: snapshot.title,
        author: snapshot.author,
        htmlOptions,
        filename: snapshot.filename,
        compileStory: compileInkScript,
        createSourceBundle: snapshot.createSourceBundle,
      }, format);
      return { ok: true, ...exported };
    } catch (error) {
      onError?.("Failed to export HTML", error);
      return {
        ok: false,
        message: error instanceof Error ? error.message : "Unknown error",
        error,
      };
    } finally {
      setIsExporting(false);
    }
  }, [getSnapshot, onError]);

  return {
    exportInk,
    exportJson,
    exportHtml,
    isExporting,
  };
}
