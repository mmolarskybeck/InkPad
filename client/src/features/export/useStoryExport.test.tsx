import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useStoryExport } from "./useStoryExport";
import type { HtmlExportOptions } from "./html-export-options";

vi.mock("@/lib/analytics", () => ({ trackExportClicked: vi.fn() }));

const htmlOptions: HtmlExportOptions = {
  title: "A Story",
  author: "Author",
  theme: "light",
  font: "serif",
  includeReadme: true,
  includeSource: false,
};

describe("useStoryExport HTML result", () => {
  it("returns an actionable failure result and invokes the configured error callback", async () => {
    const onError = vi.fn();
    const { result } = renderHook(() => useStoryExport({
      getSource: () => "-> ending",
      title: "A Story",
      author: "Author",
      filename: "story.ink",
      compileStory: vi.fn().mockResolvedValue({
        compiledJson: null,
        errors: [{ message: "Compilation failed" }],
      }),
      onError,
    }));

    let exportResult;
    await act(async () => {
      exportResult = await result.current.exportHtml(htmlOptions);
    });

    expect(exportResult).toMatchObject({ ok: false, message: "Compilation failed" });
    expect(onError).toHaveBeenCalledWith("Failed to export HTML", expect.any(Error));
  });
});
