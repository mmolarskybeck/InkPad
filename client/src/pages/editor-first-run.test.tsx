import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "@/App";
import { isAnalyticsEnabled } from "@/lib/analytics";
import { FileOperations } from "@/lib/file-operations";
import { setApplePlatformForTests } from "@/lib/keyboard-shortcuts";
import { TUTORIAL_FILE_NAME, TUTORIAL_STORY } from "@/data/tutorial-story";

const usageStatsNotice = { name: "Help improve InkPad?" };

vi.mock("@/components/editor/codemirror-editor", async () => {
  const { forwardRef, useImperativeHandle, useRef } = await import("react");
  return {
    CodeMirrorEditor: forwardRef(function TestEditor(
      { value, onChange }: { value: string; onChange: (value: string) => void },
      ref,
    ) {
      const input = useRef<HTMLTextAreaElement>(null);
      useImperativeHandle(ref, () => ({
        getValue: () => input.current?.value ?? value,
        flushChanges: () => {},
        layout: () => {},
        focus: () => input.current?.focus(),
      }), [value]);
      return <textarea ref={input} aria-label="Ink source" value={value} onChange={(event) => onChange(event.target.value)} />;
    }),
  };
});

beforeEach(async () => {
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("localStorage", window.sessionStorage);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.startsWith("(min-width:"),
    addEventListener() {},
    removeEventListener() {},
  }));
  localStorage.clear();
  FileOperations.resetForTests();
  await FileOperations.init();
});

afterEach(() => {
  vi.restoreAllMocks();
  FileOperations.resetForTests();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  setApplePlatformForTests(null);
});

async function renderFirstRun() {
  render(<App />);
  await screen.findByRole("button", { name: "Don’t share" });
  const editor = await screen.findByRole("textbox", { name: "Ink source" });
  expect(editor).toHaveValue(TUTORIAL_STORY);
  // Wait for the tutorial to autosave so New doesn't stop to ask about unsaved work.
  await waitFor(() => expect(FileOperations.fileExists(TUTORIAL_FILE_NAME)).toBe(true), { timeout: 5000 });
  await waitFor(() => expect(screen.getByTestId("save-status-trigger")).toHaveAccessibleName(/Autosaved/));
  return editor;
}

it("opens the tutorial on first run and saves it under its stable name", async () => {
  await renderFirstRun();
});

it("creates a new project with ⌥⌘N, ignoring ⌘N, which browsers keep for new windows", async () => {
  setApplePlatformForTests(true);
  const editor = await renderFirstRun();

  fireEvent.keyDown(window, { key: "n", code: "KeyN", metaKey: true });
  expect(editor).toHaveValue(TUTORIAL_STORY);

  // Option+N on macOS reports a dead key, so the handler must match the physical key.
  fireEvent.keyDown(window, { key: "Dead", code: "KeyN", metaKey: true, altKey: true });
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Ink source" })).toHaveValue(""));
});

it("leaves AltGr+N alone on Windows layouts where it types a letter", async () => {
  setApplePlatformForTests(false);
  const editor = await renderFirstRun();

  fireEvent.keyDown(window, { key: "ń", code: "KeyN", ctrlKey: true, altKey: true });
  expect(editor).toHaveValue(TUTORIAL_STORY);

  fireEvent.keyDown(window, { key: "n", code: "KeyN", ctrlKey: true, altKey: true });
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Ink source" })).toHaveValue(""));
});

it("waits for opt-in, remembers it across reloads, and lets Settings turn it off or on", async () => {
  const firstVisit = render(<App />);
  await screen.findByRole("complementary", usageStatsNotice);
  expect(isAnalyticsEnabled()).toBe(false);
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(await screen.findByRole("textbox", { name: "Ink source" })).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Share stats" }));
  expect(isAnalyticsEnabled()).toBe(true);
  firstVisit.unmount();

  render(<App />);
  await screen.findByRole("textbox", { name: "Ink source" });
  expect(screen.queryByRole("complementary", usageStatsNotice)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
  fireEvent.mouseDown(await screen.findByRole("tab", { name: "InkPad" }), { button: 0 });
  const toggle = await screen.findByRole("switch", { name: "Share anonymous usage stats" });
  expect(toggle).toBeChecked();
  fireEvent.click(toggle);
  expect(toggle).not.toBeChecked();
  expect(isAnalyticsEnabled()).toBe(false);
  fireEvent.click(toggle);
  expect(toggle).toBeChecked();
  expect(isAnalyticsEnabled()).toBe(true);
});

it("remembers dismissal as a decision to leave usage stats off", async () => {
  const firstVisit = render(<App />);
  const prompt = await screen.findByRole("button", { name: "Dismiss metrics prompt" });
  fireEvent.click(prompt);
  expect(isAnalyticsEnabled()).toBe(false);
  firstVisit.unmount();

  render(<App />);
  await screen.findByRole("textbox", { name: "Ink source" });
  expect(screen.queryByRole("complementary", usageStatsNotice)).not.toBeInTheDocument();
});
