import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { trackExportClicked } from "@/lib/analytics";
import { compileInkScript, type InkCompileResult } from "@/lib/ink-compiler";
import { useStoryExport } from "./useStoryExport";
import type { HtmlExportOptions } from "./html-export-options";
import { createStoryZip } from "./zipExport";

vi.mock("@/lib/analytics", () => ({ trackExportClicked: vi.fn() }));
vi.mock("@/lib/ink-compiler", () => ({ compileInkScript: vi.fn() }));
vi.mock("@/features/files/fileDownload", () => ({ downloadBlob: vi.fn(), downloadTextFile: vi.fn() }));
vi.mock("./htmlTemplate", () => ({ buildStoryHtml: vi.fn().mockResolvedValue("<html></html>") }));
vi.mock("./zipExport", () => ({ createStoryZip: vi.fn().mockResolvedValue(new Blob()) }));

const htmlOptions: HtmlExportOptions = {
  title: "A Story",
  author: "Author",
  theme: "light",
  font: "serif",
  includeReadme: true,
  includeSource: false,
};

function makeSnapshot(source: string) {
  return {
    source,
    compileInput: { entryFile: "story.ink", files: { "story.ink": source } },
    title: "A Story",
    author: "Author",
    filename: "story.ink",
    createSourceBundle: vi.fn().mockResolvedValue(new Blob([source])),
  };
}

describe("useStoryExport HTML result", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns an actionable failure result and invokes the configured error callback", async () => {
    vi.mocked(compileInkScript).mockResolvedValue({
      requestId: "export",
      runtimeStory: null,
      errors: [{ message: "Compilation failed", line: 1, column: 0, type: "error" }],
      knots: [],
    });
    const onError = vi.fn();
    const { result } = renderHook(() => useStoryExport({
      getSnapshot: () => makeSnapshot("-> ending"),
      onError,
    }));

    let exportResult;
    await act(async () => {
      exportResult = await result.current.exportHtml(htmlOptions);
    });

    expect(exportResult).toMatchObject({ ok: false, message: "Compilation failed" });
    expect(onError).toHaveBeenCalledWith("Failed to export HTML", expect.any(Error));
  });

  it("uses the same snapshot for compiling and bundling the source after the story changes", async () => {
    const originalSnapshot = makeSnapshot("Original story");
    const updatedSnapshot = makeSnapshot("Updated story");
    const sourceBundle = new Blob([originalSnapshot.source]);
    originalSnapshot.createSourceBundle.mockResolvedValue(sourceBundle);
    let snapshot = originalSnapshot;
    const getSnapshot = vi.fn(() => snapshot);
    const { result } = renderHook(() => useStoryExport({ getSnapshot }));

    let finishCompile!: (result: InkCompileResult) => void;
    vi.mocked(compileInkScript).mockReturnValue(new Promise((resolve) => {
      finishCompile = resolve;
    }));

    let exportResult;
    await act(async () => {
      const exportPromise = result.current.exportHtml({ ...htmlOptions, includeSource: true }, "zip");
      snapshot = updatedSnapshot;
      await vi.waitFor(() => expect(compileInkScript).toHaveBeenCalledWith(originalSnapshot.compileInput));
      finishCompile({
        requestId: "export",
        runtimeStory: null,
        errors: [],
        knots: [],
        compiledJson: "{}",
      });
      exportResult = await exportPromise;
    });

    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expect(trackExportClicked).toHaveBeenCalledWith({ format: "html", storyText: originalSnapshot.source });
    expect(originalSnapshot.createSourceBundle).toHaveBeenCalledTimes(1);
    expect(updatedSnapshot.createSourceBundle).not.toHaveBeenCalled();
    expect(createStoryZip).toHaveBeenCalledWith(expect.objectContaining({ sourceBundle }));
    expect(exportResult).toMatchObject({ ok: true, includedFiles: ["README.html", "source.inkpad"] });
  });
});
