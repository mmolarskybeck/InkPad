import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAutosave } from "./use-autosave";

const originalBroadcastChannel = globalThis.BroadcastChannel;

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: originalBroadcastChannel });
});

function disableBroadcastChannel() {
  Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: undefined });
}

function installFollowerChannel() {
  class IsolatedChannel { onmessage = null; postMessage() {} close() {} }
  Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: IsolatedChannel });
}

describe("useAutosave", () => {
  it("falls back to single-tab leadership without BroadcastChannel", () => {
    disableBroadcastChannel();
    const { result } = renderHook(() => useAutosave({ fileName: "story.ink", content: "Story", onSave: async () => {} }));
    expect(result.current.isLeader).toBe(true);
  });

  it("allows manual saves before a tab becomes leader", async () => {
    vi.useFakeTimers();
    installFollowerChannel();
    const onSave = vi.fn(async () => {});
    const { result } = renderHook(() => useAutosave({ fileName: "story.ink", content: "Changed", onSave }));
    expect(result.current.isLeader).toBe(false);
    await act(() => result.current.saveNow());
    expect(onSave).toHaveBeenCalledWith("story.ink", "Changed");
  });

  it("marks edits immediately and returns clean when matching a confirmed save", () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    const onSave = vi.fn(async () => {});
    const { result, rerender } = renderHook(({ content }) => useAutosave({ fileName: "story.ink", content, debounceMs: 1000, onSave }), { initialProps: { content: "Story" } });
    act(() => result.current.markSaved("story.ink", "Story"));
    expect(result.current.saveState).toBe("saved");
    rerender({ content: "Story changed" });
    expect(result.current.saveState).toBe("dirty");
    rerender({ content: "Story" });
    expect(result.current.saveState).toBe("saved");
    act(() => vi.advanceTimersByTime(1000));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows modified state in a follower tab without scheduling an autosave", () => {
    vi.useFakeTimers();
    installFollowerChannel();
    const onSave = vi.fn(async () => {});
    const { result, rerender } = renderHook(({ content }) => useAutosave({ fileName: "story.ink", content, debounceMs: 1000, onSave }), { initialProps: { content: "Story" } });
    act(() => result.current.markSaved("story.ink", "Story"));
    expect(result.current.isLeader).toBe(false);
    rerender({ content: "Story changed" });
    expect(result.current.saveState).toBe("dirty");
    act(() => vi.advanceTimersByTime(1000));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("autosaves initial content because no persisted baseline is assumed", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    const onSave = vi.fn(async () => {});
    const { result } = renderHook(() => useAutosave({ fileName: "sample.ink", content: "Sample", debounceMs: 20, onSave }));
    expect(result.current.saveState).toBe("dirty");
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    expect(onSave).toHaveBeenCalledWith("sample.ink", "Sample");
    expect(result.current.saveState).toBe("saved");
  });

  it("starts saved for an exact persisted startup snapshot and autosaves later edits", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    const onSave = vi.fn(async () => {});
    const { result, rerender } = renderHook(({ content }) => useAutosave({
      fileName: "story.ink",
      content,
      debounceMs: 10,
      onSave,
      initialSavedSnapshot: { fileName: "story.ink", content: "Stored", lastSavedAt: 1234 },
    }), { initialProps: { content: "Stored" } });
    expect(result.current.saveState).toBe("saved");
    expect(result.current.lastSavedAt).toBe(1234);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave).not.toHaveBeenCalled();

    rerender({ content: "Edited" });
    expect(result.current.saveState).toBe("dirty");
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave).toHaveBeenCalledWith("story.ink", "Edited");
    expect(result.current.saveState).toBe("saved");
  });

  it("does not trust an initial saved snapshot that does not match current content", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    const onSave = vi.fn(async () => {});
    const { result } = renderHook(() => useAutosave({
      fileName: "story.ink",
      content: "Current",
      debounceMs: 10,
      onSave,
      initialSavedSnapshot: { fileName: "story.ink", content: "Older" },
    }));
    expect(result.current.saveState).toBe("dirty");
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave).toHaveBeenCalledWith("story.ink", "Current");
  });

  it("reports a failed initial write and confirms persistence only after retry", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const onSave = vi.fn().mockRejectedValueOnce(new Error("Storage full")).mockResolvedValue(undefined);
    try {
      const { result } = renderHook(() => useAutosave({ fileName: "recovery.ink", content: "Recovered draft", debounceMs: 10, onSave }));
      await act(async () => { await vi.advanceTimersByTimeAsync(10); });
      expect(result.current.saveState).toBe("error");
      expect(result.current.lastSavedAt).toBeNull();
      await act(async () => { expect(await result.current.saveNow()).toBe(true); });
      expect(result.current.saveState).toBe("saved");
      expect(onSave).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  });

  it("does not mark a different current snapshot saved from an old markSaved call", () => {
    disableBroadcastChannel();
    const { result, rerender } = renderHook(({ content }) => useAutosave({ fileName: "story.ink", content, onSave: async () => {} }), { initialProps: { content: "Current" } });
    act(() => result.current.markSaved("other.ink", "Old"));
    expect(result.current.saveState).toBe("dirty");
    rerender({ content: "Changed" });
    act(() => result.current.markSaved("story.ink", "Current"));
    expect(result.current.saveState).toBe("dirty");
  });

  it("writes the latest edit after an older in-flight write", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let resolveFirst!: () => void;
    const onSave = vi.fn((_file: string, value: string) => value === "First" ? new Promise<void>((resolve) => { resolveFirst = resolve; }) : Promise.resolve());
    const { result, rerender } = renderHook(({ content }) => useAutosave({ fileName: "story.ink", content, debounceMs: 10, onSave }), { initialProps: { content: "Base" } });
    act(() => result.current.markSaved("story.ink", "Base"));
    rerender({ content: "First" });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    rerender({ content: "Latest" });
    await act(async () => { resolveFirst(); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave.mock.calls.map((call) => call[1])).toEqual(["First", "Latest"]);
    expect(result.current.saveState).toBe("saved");
  });

  it("resolves a manual save only after the latest snapshot is persisted", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let resolveFirst!: () => void;
    let resolveLatest!: () => void;
    const onSave = vi.fn((_file: string, value: string) => value === "First"
      ? new Promise<void>((resolve) => { resolveFirst = resolve; })
      : new Promise<void>((resolve) => { resolveLatest = resolve; }));
    const { result, rerender } = renderHook(({ content }) => useAutosave({ fileName: "story.ink", content, debounceMs: 10000, onSave }), { initialProps: { content: "First" } });
    let savePromise!: Promise<boolean>;
    act(() => { savePromise = result.current.saveNow(); });
    rerender({ content: "Latest" });
    await act(async () => { resolveFirst(); await Promise.resolve(); await Promise.resolve(); });
    expect(onSave.mock.calls.map((call) => call[1])).toEqual(["First", "Latest"]);
    let settled = false;
    void savePromise.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    await act(async () => { resolveLatest(); await savePromise; });
    expect(settled).toBe(true);
    expect(result.current.saveState).toBe("saved");
  });

  it("corrects persisted content when edits revert during a pending write", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let resolveFirst!: () => void;
    const onSave = vi.fn((_file: string, value: string) => value === "Changed" ? new Promise<void>((resolve) => { resolveFirst = resolve; }) : Promise.resolve());
    const { result, rerender } = renderHook(({ content }) => useAutosave({ fileName: "story.ink", content, debounceMs: 10, onSave }), { initialProps: { content: "Base" } });
    act(() => result.current.markSaved("story.ink", "Base"));
    rerender({ content: "Changed" });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    rerender({ content: "Base" });
    await act(async () => { resolveFirst(); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave.mock.calls.map((call) => call[1])).toEqual(["Changed", "Base"]);
    expect(result.current.saveState).toBe("saved");
  });

  it("saves the newly selected file after the previous file write finishes", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let resolveOld!: () => void;
    const onSave = vi.fn((file: string) => file === "old.ink" ? new Promise<void>((resolve) => { resolveOld = resolve; }) : Promise.resolve());
    const { result, rerender } = renderHook(({ fileName }) => useAutosave({ fileName, content: fileName === "old.ink" ? "Old" : "New", debounceMs: 10, onSave }), { initialProps: { fileName: "old.ink" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    rerender({ fileName: "new.ink" });
    await act(async () => { resolveOld(); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave.mock.calls.map((call) => call[0])).toEqual(["old.ink", "new.ink"]);
    expect(result.current.saveState).toBe("saved");
  });

  it("keeps disabled state and does not start a corrective write when saving is disabled", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let resolveFirst!: () => void;
    const onSave = vi.fn((_file: string, value: string) => value === "First" ? new Promise<void>((resolve) => { resolveFirst = resolve; }) : Promise.resolve());
    const { result, rerender } = renderHook(({ content, enabled }) => useAutosave({ fileName: "story.ink", content, enabled, debounceMs: 10, onSave }), { initialProps: { content: "First", enabled: true } });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    rerender({ content: "Latest", enabled: false });
    expect(result.current.saveState).toBe("disabled");
    await act(async () => { resolveFirst(); await Promise.resolve(); await Promise.resolve(); });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(result.current.saveState).toBe("disabled");
  });
});
