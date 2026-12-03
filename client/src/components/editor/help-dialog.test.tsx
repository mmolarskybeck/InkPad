import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HelpDialog, TOUCH_DEVICE_QUERY } from "./help-dialog";
import { HELP_SHORTCUTS } from "@/lib/app-shortcuts";
import { formatShortcutKey, setApplePlatformForTests } from "@/lib/keyboard-shortcuts";
import { BUG_REPORT_URL, INK_URL, INKLE_URL, LANDING_URL, PRIVACY_URL } from "@/lib/links";

function stubTouchDevice(isTouch: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === TOUCH_DEVICE_QUERY ? isTouch : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

function renderHelp(overrides: Partial<Parameters<typeof HelpDialog>[0]> = {}) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    onCloseAutoFocus: vi.fn(),
    isTutorialOpen: false,
    hasTutorial: false,
    onOpenTutorial: vi.fn(),
    onResetTutorial: vi.fn(),
    ...overrides,
  };
  render(<HelpDialog {...props} />);
  return props;
}

describe("HelpDialog", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setApplePlatformForTests(null);
  });

  it("lists every shared shortcut with the keys the app binds", () => {
    stubTouchDevice(false);
    setApplePlatformForTests(true);
    renderHelp();

    const rows = within(screen.getByRole("heading", { name: "Keyboard shortcuts" }).parentElement!)
      .getAllByRole("definition");
    expect(rows).toHaveLength(HELP_SHORTCUTS.length);
    HELP_SHORTCUTS.forEach(({ chords }, index) => {
      for (const keys of chords) {
        expect(rows[index]).toHaveTextContent(keys.map((key) => formatShortcutKey(key, true)).join(""));
      }
    });
    expect(screen.getByText("Go to definition").nextElementSibling).toHaveTextContent("F12or⌘Click");
    expect(screen.getByText("New project").nextElementSibling).toHaveTextContent("⌘⌥N");
  });

  it("hides keyboard shortcuts on touch devices", () => {
    stubTouchDevice(true);
    renderHelp();
    expect(screen.queryByRole("heading", { name: "Keyboard shortcuts" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Where your work is saved" })).toBeInTheDocument();
  });

  it("explains ink, where work is saved, and links to privacy and bug reports", () => {
    stubTouchDevice(false);
    renderHelp();
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(/ink is a scripting language/);
    for (const [name, href] of [["ink", INK_URL], ["inkle", INKLE_URL], ["InkPad", LANDING_URL]]) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("target", "_blank");
    }
    expect(screen.getByText(/saved in this browser, on this device/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Privacy/ })).toHaveAttribute("href", PRIVACY_URL);
    expect(screen.getByRole("link", { name: /Report a problem/ })).toHaveAttribute("href", BUG_REPORT_URL);
  });

  it("opens the tutorial, and offers no reset before a copy exists", async () => {
    stubTouchDevice(false);
    const props = renderHelp();
    expect(screen.queryByRole("button", { name: /Reset tutorial/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Open tutorial" }));
    expect(props.onOpenTutorial).toHaveBeenCalledOnce();
  });

  it("asks before resetting the tutorial and can be cancelled", async () => {
    stubTouchDevice(false);
    const user = userEvent.setup();
    const props = renderHelp({ isTutorialOpen: true, hasTutorial: true });
    expect(screen.queryByRole("button", { name: "Open tutorial" })).not.toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "Help" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Reset tutorial…" }));
    expect(screen.getByText(/Your edits to it will be lost/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(props.onResetTutorial).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Reset tutorial…" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Reset tutorial…" }));
    await user.click(screen.getByRole("button", { name: "Reset tutorial" }));
    expect(props.onResetTutorial).toHaveBeenCalledOnce();
  });
});
