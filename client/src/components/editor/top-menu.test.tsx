import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState, type ComponentProps } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { createSingleFileProject } from "@/lib/ink-project";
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
    onDuplicateProject: vi.fn(),
    onManageSaves: vi.fn(),
    onTitleChange: vi.fn(),
    onRun: vi.fn(),
    onOpenSettings: vi.fn(),
    isTutorialOpen: false,
    hasTutorial: () => false,
    onOpenTutorial: vi.fn(),
    onResetTutorial: vi.fn(),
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
  it("shows a saved project's name in Recent even when its story title differs", async () => {
    const user = userEvent.setup();
    const props = makeProps("saved");
    props.recentFiles = [{
      name: "draft-copy.ink",
      content: JSON.stringify(createSingleFileProject({
        name: "A New Draft",
        fileName: "draft-copy.ink",
        content: "# title: Story Title",
      })),
      lastModified: 1,
      settings: { title: "Story Title" },
    }];
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Open menu" }));
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByText("A New Draft")).toBeInTheDocument();
    expect(screen.queryByText("Story Title")).not.toBeInTheDocument();
  });

  it("opens Duplicate project from the Save menu and shows the browser storage helper", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.startsWith("(min-width:"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const user = userEvent.setup();
    const props = makeProps("saved");
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Projects are saved in this browser.")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^Save/ })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Duplicate project…" }));
    expect(props.onDuplicateProject).toHaveBeenCalledOnce();
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it.each([
    ["saved", "Saved", "Autosaved in this browser"],
    ["saving", "Saving…", "Saving changes"],
    ["dirty", "Saving…", "Saving changes"],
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
    expect(screen.getByRole("heading", { name: "Saved in this browser" })).toBeInTheDocument();
    expect(screen.getByText("Your work is saved automatically in this browser, without an account or cloud storage.")).toBeInTheDocument();
    expect(screen.getByText("Export your story regularly to keep a separate copy. Your browser can clear saved projects.")).toBeInTheDocument();
    expect(screen.getByText("Export an .ink file to keep a separate copy of this story.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export story backup" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Manage projects" })).toBeEnabled();
  });

  it("describes pending and disabled saves without claiming the work is saved", async () => {
    const user = userEvent.setup();
    const props = makeProps("dirty");
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);
    await user.click(screen.getByRole("button", { name: "Saving changes. Storage and export details" }));
    expect(screen.getByRole("heading", { name: "Saving changes" })).toBeInTheDocument();
    expect(screen.getByText("Your latest changes are waiting to be saved in this browser.")).toBeInTheDocument();
    expect(screen.queryByText(/Your work is saved automatically/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close save and backup details" }));

    const disabledProps = makeProps("disabled");
    const view = render(<TooltipProvider><TopMenu {...disabledProps} /></TooltipProvider>);
    await user.click(screen.getByRole("button", { name: "Autosave disabled. Storage and export details" }));
    expect(screen.getByRole("heading", { name: "Autosave unavailable" })).toBeInTheDocument();
    expect(screen.getByText("Autosave is unavailable in this browser. Export a backup to keep a separate copy.")).toBeInTheDocument();
    view.unmount();
  });

  it("shows the captured save failure reason and backup recovery action", async () => {
    const user = userEvent.setup();
    const props = { ...makeProps("saved"), saveErrorMessage: "Browser storage is full. Free up space and try saving again." };
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);
    await user.click(screen.getByRole("button", { name: "Save failed. Storage and export details" }));
    expect(screen.getByRole("heading", { name: "Couldn’t save changes" })).toBeInTheDocument();
    expect(screen.getByText(/Your latest changes weren’t saved in this browser\. Browser storage is full/)).toBeInTheDocument();
    expect(screen.getByText("Export a backup just in case. Clearing browser data may remove saved projects.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export story backup" })).toBeEnabled();
  });

  it("shows saving text while the loader spins through the debounce", () => {
    const originalMatchMedia = window.matchMedia;
    vi.useFakeTimers();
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
      const spinner = button.querySelector(".save-status-spinner");
      expect(status).toHaveTextContent("Saving changes");
      expect(button).toHaveTextContent("Saving…");
      expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(spinner).toBeInTheDocument();

      view.rerender(<TooltipProvider><TopMenu {...makeProps("saving")} /></TooltipProvider>);
      expect(screen.getByRole("status")).toHaveTextContent("Saving changes");
      expect(screen.getByRole("button", { name: "Saving changes. Storage and export details" })).toHaveTextContent("Saving…");
      expect(screen.getByRole("button", { name: "Saving changes. Storage and export details" }).querySelector(".save-status-spinner")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Saving changes. Storage and export details" })).toHaveTextContent("Saving…");
      view.unmount();
    } finally {
      if (originalMatchMedia) {
        Object.defineProperty(window, "matchMedia", { configurable: true, value: originalMatchMedia });
      } else {
        Reflect.deleteProperty(window, "matchMedia");
      }
      vi.useRealTimers();
    }
  });

  it("auto-opens storage details without taking editor focus and closes on Escape", () => {
    const props = { ...makeProps("saved"), openStorageDetailsSignal: 1 };
    const view = render(<TooltipProvider><input aria-label="Editor" /><TopMenu {...props} openStorageDetailsSignal={0} /></TooltipProvider>);
    const editor = screen.getByRole("textbox", { name: "Editor" });
    editor.focus();
    view.rerender(<TooltipProvider><input aria-label="Editor" /><TopMenu {...props} /></TooltipProvider>);
    expect(editor).toHaveFocus();
    expect(screen.getByRole("heading", { name: "Saved in this browser" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close save and backup details" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("heading", { name: "Saved in this browser" })).not.toBeInTheDocument();
  });

  it("exports a project backup for a multi-file story and closes the panel first", async () => {
    const user = userEvent.setup();
    const props = makeProps("saved");
    props.hasMultipleFiles = true;
    props.onExportProject = vi.fn();
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    expect(screen.getByText("Export an .inkpad file to keep a separate copy of this project.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Export project backup" }));
    await waitFor(() => expect(props.onExportProject).toHaveBeenCalledOnce());
    expect(props.onExportInk).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Saved in this browser" })).not.toBeInTheDocument();
  });

  it("backs up a single-file story as Ink even when project export exists", async () => {
    const user = userEvent.setup();
    const props = makeProps("saved");
    props.onExportProject = vi.fn();
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    expect(screen.getByText("Export an .ink file to keep a separate copy of this story.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Export story backup" }));
    await waitFor(() => expect(props.onExportInk).toHaveBeenCalledOnce());
    expect(props.onExportProject).not.toHaveBeenCalled();
  });

  it("falls back to the Ink file for multi-file stories when project export is unavailable", async () => {
    const user = userEvent.setup();
    const props = { ...makeProps("saved"), hasMultipleFiles: true };
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    expect(screen.getByText("Export an .ink file to keep a separate copy of this story.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Export story backup" }));
    await waitFor(() => expect(props.onExportInk).toHaveBeenCalledOnce());
  });

  it("closes the panel before opening project management", async () => {
    const user = userEvent.setup();
    const props = makeProps("saved");
    render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);

    await user.click(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }));
    await user.click(screen.getByRole("button", { name: "Manage projects" }));
    await waitFor(() => expect(props.onManageSaves).toHaveBeenCalledOnce());
    expect(screen.queryByRole("heading", { name: "Saved in this browser" })).not.toBeInTheDocument();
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
    expect(button.querySelector(".save-status-check-path")).not.toHaveClass("is-animating");
  });

  it("animates the check only after a save completes", () => {
    const props = makeProps("saving");
    const { rerender } = render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);
    expect(screen.getByRole("button", { name: "Saving changes. Storage and export details" }).querySelector(".save-status-spinner")).toBeInTheDocument();
    rerender(<TooltipProvider><TopMenu {...makeProps("saved")} /></TooltipProvider>);
    expect(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" }).querySelector(".save-status-check-path")).toHaveClass("is-animating");
  });

  it("restarts confirmation after a new save and does not hide failure states", () => {
    vi.useFakeTimers();
    const props = makeProps("saved");
    const { rerender } = render(<TooltipProvider><TopMenu {...props} /></TooltipProvider>);
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.getByRole("button", { name: "Autosaved in this browser. Storage and export details" })).not.toHaveTextContent("Saved");

    rerender(<TooltipProvider><TopMenu {...makeProps("saving")} /></TooltipProvider>);
    expect(screen.getByRole("button", { name: "Saving changes. Storage and export details" })).toHaveTextContent("Saving…");
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByRole("button", { name: "Saving changes. Storage and export details" })).toHaveTextContent("Saving…");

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
  vi.unstubAllGlobals();
});
