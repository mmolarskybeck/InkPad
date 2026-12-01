import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState, type ComponentProps } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TopMenu } from "./top-menu";

type Props = ComponentProps<typeof TopMenu>;

function makeProps(saveState: NonNullable<Props["saveState"]>): Props {
  return {
    title: "A Story",
    knots: [],
    onNew: vi.fn(),
    onOpen: vi.fn(),
    recentFiles: [],
    currentFileName: "a-story.ink",
    exportMetadata: { title: "A Story", author: "", theme: null, sourceFields: new Set() },
    storyTypeface: "serif",
    onOpenRecent: vi.fn(),
    onSave: vi.fn(),
    onSaveAs: vi.fn(),
    onManageSaves: vi.fn(),
    onTitleChange: vi.fn(),
    onRun: vi.fn(),
    onOpenSettings: vi.fn(),
    onExportInk: vi.fn(),
    onExportJson: vi.fn(),
    resolvedTheme: "light",
    resolvedFromSystem: false,
    onExportHtml: vi.fn(async () => ({ ok: true as const, filename: "a-story.zip", includedFiles: [] })),
    onSetFileTheme: vi.fn(),
    onStoryTypefaceChange: vi.fn(),
    saveState,
  };
}

describe("TopMenu save status", () => {
  it.each([
    ["saved", "Saved", "Autosaved in this browser"],
    ["saving", "", "Saving changes"],
    ["dirty", "", "Saving changes"],
    ["error", "Save failed", "Save failed"],
    ["disabled", "Autosave off", "Autosave disabled"],
  ] as const)("shows the %s state and announces it to assistive technology", (saveState, visibleLabel, announcement) => {
    render(<TooltipProvider><TopMenu {...makeProps(saveState)} /></TooltipProvider>);

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(announcement);
    expect(status).toHaveAttribute("aria-live", "polite");
    const statusButton = screen.getByRole("button", { name: `${announcement}. Storage and export details` });
    expect(statusButton).toHaveTextContent(visibleLabel);
  });

  it("opens the Save and backup panel from the save status icon or label", async () => {
    const user = userEvent.setup();
    render(<TooltipProvider><TopMenu {...makeProps("saved")} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    expect(screen.getByRole("heading", { name: "Save & backup" })).toBeInTheDocument();
    expect(screen.getByText(/InkPad saves your projects locally in this browser profile/)).toBeInTheDocument();
    expect(screen.getByText(/Clearing site data can remove them/)).toBeInTheDocument();
    expect(screen.getByText("Download your .ink file to back up this story and open it in any Ink editor.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back up this story" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Manage projects" })).toBeEnabled();
  });

  it("keeps queued and active saving announcements identical while hiding animated dots", () => {
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({
        matches: query.startsWith("(min-width:"),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as MediaQueryList),
    });

    try {
      const props = makeProps("dirty");
      const view = render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);
      const status = screen.getByRole("status");
      const button = screen.getByRole("button", { name: "Saving changes. Storage and export details" });
      const dots = button.querySelector(".save-status-ellipsis");
      expect(status).toHaveTextContent("Saving changes");
      expect(button).toHaveTextContent("Saving");
      expect(dots).toHaveAttribute("aria-hidden", "true");

      view.rerender(<TooltipProvider><TopMenu {...makeProps("saving")} /></TooltipProvider>);
      expect(screen.getByRole("status")).toHaveTextContent("Saving changes");
      expect(screen.getByRole("button", { name: "Saving changes. Storage and export details" })).toHaveTextContent("Saving");
      view.unmount();
    } finally {
      if (originalMatchMedia) {
        Object.defineProperty(window, "matchMedia", { configurable: true, value: originalMatchMedia });
      } else {
        Reflect.deleteProperty(window, "matchMedia");
      }
    }
  });

  it("exports a project backup for a multi-file story and closes the panel first", async () => {
    const user = userEvent.setup();
    const props = makeProps("saved");
    props.hasMultipleFiles = true;
    props.onExportProject = vi.fn();
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    expect(screen.getByText("Download your .inkpad file to back up this project and reopen it in InkPad anytime.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back up this project" }));
    await waitFor(() => expect(props.onExportProject).toHaveBeenCalledOnce());
    expect(props.onExportInk).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Save & backup" })).not.toBeInTheDocument();
  });

  it("backs up a single-file story as Ink even when project export exists", async () => {
    const user = userEvent.setup();
    const props = makeProps("saved");
    props.onExportProject = vi.fn();
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    expect(screen.getByText("Download your .ink file to back up this story and open it in any Ink editor.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back up this story" }));
    await waitFor(() => expect(props.onExportInk).toHaveBeenCalledOnce());
    expect(props.onExportProject).not.toHaveBeenCalled();
  });

  it("falls back to the Ink file for multi-file stories when project export is unavailable", async () => {
    const user = userEvent.setup();
    const props = { ...makeProps("saved"), hasMultipleFiles: true };
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    expect(screen.getByText("Download your .ink file to back up this story and open it in any Ink editor.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back up this story" }));
    await waitFor(() => expect(props.onExportInk).toHaveBeenCalledOnce());
  });

  it("closes the panel before opening project management", async () => {
    const user = userEvent.setup();
    const props = makeProps("saved");
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    await user.click(screen.getByRole("button", { name: "Manage projects" }));
    await waitFor(() => expect(props.onManageSaves).toHaveBeenCalledOnce());
    expect(screen.queryByRole("heading", { name: "Save & backup" })).not.toBeInTheDocument();
  });

  it("hands focus to project management so Escape closes it on the first press", async () => {
    const user = userEvent.setup();
    function ProjectManagerHarness() {
      const [open, setOpen] = useState(false);
      const props = makeProps("saved");
      props.onManageSaves = () => setOpen(true);
      return (
        <TooltipProvider>
          <TopMenu {...props} />
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent>
              <DialogTitle>Saved projects</DialogTitle>
              <DialogDescription>Choose a project to open.</DialogDescription>
              <input aria-label="Find saved project" autoFocus />
            </DialogContent>
          </Dialog>
        </TooltipProvider>
      );
    }

    render(<ProjectManagerHarness />);
    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    await user.click(screen.getByRole("button", { name: "Manage projects" }));

    const dialog = await screen.findByRole("dialog", { name: "Saved projects" });
    expect(screen.getByRole("textbox", { name: "Find saved project" })).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  });

  it("disables backup export while an export is already running", async () => {
    const user = userEvent.setup();
    const props = { ...makeProps("saved"), isExporting: true };
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    expect(screen.getByRole("button", { name: "Preparing…" })).toBeDisabled();
    expect(props.onExportInk).not.toHaveBeenCalled();
  });

  it("shows Saved briefly, then keeps only the check while preserving the accessible name", () => {
    vi.useFakeTimers();
    render(<TooltipProvider><TopMenu {...makeProps("saved")} /></TooltipProvider>);
    const button = screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" });

    expect(button).toHaveTextContent("Saved");
    act(() => vi.advanceTimersByTime(3499));
    expect(button).toHaveTextContent("Saved");
    act(() => vi.advanceTimersByTime(1));
    expect(button).not.toHaveTextContent("Saved");
    expect(button.querySelector("svg")).toBeInTheDocument();
  });

  it("restarts confirmation after a new save and does not hide failure states", () => {
    vi.useFakeTimers();
    const props = makeProps("saved");
    const { rerender } = render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" })).not.toHaveTextContent("Saved");

    rerender(<TooltipProvider><TopMenu {...makeProps("saving")} /></TooltipProvider>);
    expect(screen.getByRole("button", { name: "Saving changes. Storage and export details" })).not.toHaveTextContent("Saving");
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByRole("button", { name: "Saving changes. Storage and export details" })).not.toHaveTextContent("Saving");

    rerender(<TooltipProvider><TopMenu {...makeProps("saved")} /></TooltipProvider>);
    const savedButton = screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" });
    expect(savedButton).toHaveTextContent("Saved");
    act(() => vi.advanceTimersByTime(3500));
    expect(savedButton).not.toHaveTextContent("Saved");

    rerender(<TooltipProvider><TopMenu {...makeProps("error")} /></TooltipProvider>);
    const failedButton = screen.getByRole("button", { name: "Save failed. Storage and export details" });
    act(() => vi.advanceTimersByTime(30_000));
    expect(failedButton).toHaveTextContent("Save failed");
  });

  it("cleans up the saved confirmation timer when unmounted", () => {
    vi.useFakeTimers();
    const { unmount } = render(<TooltipProvider><TopMenu {...makeProps("saved")} /></TooltipProvider>);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

afterEach(() => {
  vi.useRealTimers();
});
