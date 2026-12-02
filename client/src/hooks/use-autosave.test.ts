import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StoredStorySettings } from "@/lib/file-operations";
import { useAutosave, type SaveSnapshot } from "./use-autosave";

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

function snapshot(fileName: string, content: string, settings?: StoredStorySettings): SaveSnapshot {
  return { projectId: "test-project", fileName, content, settings };
}

describe("useAutosave", () => {
  it("falls back to single-tab leadership without BroadcastChannel", () => {
    disableBroadcastChannel();
    const { result } = renderHook(() => useAutosave({ snapshot: snapshot("story.ink", "Story"), onSave: async () => {} }));
    expect(result.current.isLeader).toBe(true);
  });

  it("allows manual saves before a tab becomes leader", async () => {
    vi.useFakeTimers();
    installFollowerChannel();
    const onSave = vi.fn(async () => {});
    const { result } = renderHook(() => useAutosave({ snapshot: snapshot("story.ink", "Changed"), onSave }));
    expect(result.current.isLeader).toBe(false);
    await act(() => result.current.saveNow());
    expect(onSave).toHaveBeenCalledWith(snapshot("story.ink", "Changed"));
  });

  it("marks edits immediately and returns clean when matching a confirmed save", () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    const onSave = vi.fn(async () => {});
    const { result, rerender } = renderHook(({ content }) => useAutosave({ snapshot: snapshot("story.ink", content), debounceMs: 1000, onSave, initialSavedSnapshot: snapshot("story.ink", "Story") }), { initialProps: { content: "Story" } });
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
    const { result, rerender } = renderHook(({ content }) => useAutosave({ snapshot: snapshot("story.ink", content), debounceMs: 1000, onSave, initialSavedSnapshot: snapshot("story.ink", "Story") }), { initialProps: { content: "Story" } });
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
    const { result } = renderHook(() => useAutosave({ snapshot: snapshot("sample.ink", "Sample"), debounceMs: 20, onSave }));
    expect(result.current.saveState).toBe("dirty");
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    expect(onSave).toHaveBeenCalledWith(snapshot("sample.ink", "Sample"));
    expect(result.current.saveState).toBe("saved");
  });

  it("starts saved for an exact persisted startup snapshot and autosaves later edits", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    const onSave = vi.fn(async () => {});
    const { result, rerender } = renderHook(({ content }) => useAutosave({
      snapshot: snapshot("story.ink", content),
      debounceMs: 10,
      onSave,
      initialSavedSnapshot: snapshot("story.ink", "Stored"),
    }), { initialProps: { content: "Stored" } });
    expect(result.current.saveState).toBe("saved");
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave).not.toHaveBeenCalled();

    rerender({ content: "Edited" });
    expect(result.current.saveState).toBe("dirty");
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave).toHaveBeenCalledWith(snapshot("story.ink", "Edited"));
    expect(result.current.saveState).toBe("saved");
  });

  it("does not trust an initial saved snapshot that does not match current content", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    const onSave = vi.fn(async () => {});
    const { result } = renderHook(() => useAutosave({
      snapshot: snapshot("story.ink", "Current"),
      debounceMs: 10,
      onSave,
      initialSavedSnapshot: snapshot("story.ink", "Older"),
    }));
    expect(result.current.saveState).toBe("dirty");
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave).toHaveBeenCalledWith(snapshot("story.ink", "Current"));
  });

  it("reports a failed initial write and confirms persistence only after retry", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const onSave = vi.fn().mockRejectedValueOnce(new Error("Storage full")).mockResolvedValue(undefined);
    try {
      const { result } = renderHook(() => useAutosave({ snapshot: snapshot("recovery.ink", "Recovered draft"), debounceMs: 10, onSave }));
      await act(async () => { await vi.advanceTimersByTimeAsync(10); });
      expect(result.current.saveState).toBe("error");
      await act(async () => { expect(await result.current.saveNow()).toBe(true); });
      expect(result.current.saveState).toBe("saved");
      expect(onSave).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  });

  it("confirms persistence only for the exact saved snapshot", () => {
    disableBroadcastChannel();
    const saved = snapshot("story.ink", "Current");
    const { result, rerender } = renderHook(({ content }) => useAutosave({
      snapshot: snapshot("story.ink", content),
      initialSavedSnapshot: saved,
      onSave: async () => {},
    }), { initialProps: { content: "Current" } });
    expect(result.current.isSnapshotSaved(saved)).toBe(true);
    expect(result.current.isSnapshotSaved(snapshot("other.ink", "Current"))).toBe(false);
    rerender({ content: "Changed" });
    expect(result.current.isSnapshotSaved(snapshot("story.ink", "Changed"))).toBe(false);
    expect(result.current.saveState).toBe("dirty");
  });

  it("writes the latest edit after an older in-flight write", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let resolveFirst!: () => void;
    const onSave = vi.fn(({ content }: SaveSnapshot) => content === "First" ? new Promise<void>((resolve) => { resolveFirst = resolve; }) : Promise.resolve());
    const { result, rerender } = renderHook(({ content }) => useAutosave({ snapshot: snapshot("story.ink", content), debounceMs: 10, onSave, initialSavedSnapshot: snapshot("story.ink", "Base") }), { initialProps: { content: "Base" } });
    rerender({ content: "First" });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    rerender({ content: "Latest" });
    await act(async () => { resolveFirst(); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave.mock.calls).toEqual([[snapshot("story.ink", "First")], [snapshot("story.ink", "Latest")]]);
    expect(result.current.saveState).toBe("saved");
  });

  it("writes a settings-only revision after an in-flight content write", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    const initial = snapshot("story.ink", "Base", { author: "Old" });
    const contentEdit = snapshot("story.ink", "Changed", { author: "Old" });
    const settingsEdit = snapshot("story.ink", "Changed", { author: "New" });
    let resolveFirst!: () => void;
    const firstWrite = new Promise<void>((resolve) => { resolveFirst = resolve; });
    const onSave = vi.fn<(_: SaveSnapshot) => Promise<void>>()
      .mockReturnValueOnce(firstWrite)
      .mockResolvedValue(undefined);
    const { result, rerender } = renderHook(({ desired }) => useAutosave({
      snapshot: desired,
      initialSavedSnapshot: initial,
      debounceMs: 10,
      onSave,
    }), { initialProps: { desired: initial } });
    expect(result.current.saveState).toBe("saved");

    rerender({ desired: contentEdit });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    rerender({ desired: settingsEdit });
    expect(onSave.mock.calls).toEqual([[contentEdit]]);

    await act(async () => { resolveFirst(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave.mock.calls).toEqual([[contentEdit], [settingsEdit]]);
    expect(result.current.saveState).toBe("saved");
    expect(result.current.isSnapshotSaved(settingsEdit)).toBe(true);
  });

  it("resolves a manual save only after the latest snapshot is persisted", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let resolveFirst!: () => void;
    let resolveLatest!: () => void;
    const onSave = vi.fn(({ content }: SaveSnapshot) => content === "First"
      ? new Promise<void>((resolve) => { resolveFirst = resolve; })
      : new Promise<void>((resolve) => { resolveLatest = resolve; }));
    const { result, rerender } = renderHook(({ content }) => useAutosave({ snapshot: snapshot("story.ink", content), debounceMs: 10000, onSave }), { initialProps: { content: "First" } });
    let savePromise!: Promise<boolean>;
    act(() => { savePromise = result.current.saveNow(); });
    rerender({ content: "Latest" });
    await act(async () => { resolveFirst(); await Promise.resolve(); await Promise.resolve(); });
    expect(onSave.mock.calls).toEqual([[snapshot("story.ink", "First")], [snapshot("story.ink", "Latest")]]);
    let settled = false;
    void savePromise.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    await act(async () => { resolveLatest(); await savePromise; });
    expect(settled).toBe(true);
    expect(result.current.saveState).toBe("saved");
  });

  it("tries a newer revision when an older in-flight write fails", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let rejectFirst!: (error: Error) => void;
    const onSave = vi.fn<(snapshot: SaveSnapshot) => Promise<void>>(async () => {})
      .mockImplementationOnce(() => new Promise<void>((_, reject) => { rejectFirst = reject; }));
    const { result, rerender } = renderHook(({ content }) => useAutosave({
      snapshot: snapshot("story.ink", content),
      debounceMs: 10,
      onSave,
    }), { initialProps: { content: "First" } });

    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    rerender({ content: "Latest" });
    await act(async () => { rejectFirst(new Error("Older write failed")); });

    expect(onSave.mock.calls).toEqual([
      [snapshot("story.ink", "First")],
      [snapshot("story.ink", "Latest")],
    ]);
    expect(result.current.saveState).toBe("saved");
  });

  it("corrects persisted content when edits revert during a pending write", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let resolveFirst!: () => void;
    const onSave = vi.fn(({ content }: SaveSnapshot) => content === "Changed" ? new Promise<void>((resolve) => { resolveFirst = resolve; }) : Promise.resolve());
    const { result, rerender } = renderHook(({ content }) => useAutosave({ snapshot: snapshot("story.ink", content), debounceMs: 10, onSave, initialSavedSnapshot: snapshot("story.ink", "Base") }), { initialProps: { content: "Base" } });
    rerender({ content: "Changed" });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    rerender({ content: "Base" });
    await act(async () => { resolveFirst(); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave.mock.calls).toEqual([[snapshot("story.ink", "Changed")], [snapshot("story.ink", "Base")]]);
    expect(result.current.saveState).toBe("saved");
  });

  it("saves the newly selected file after the previous file write finishes", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let resolveOld!: () => void;
    const onSave = vi.fn(({ fileName }: SaveSnapshot) => fileName === "old.ink" ? new Promise<void>((resolve) => { resolveOld = resolve; }) : Promise.resolve());
    const { result, rerender } = renderHook(({ fileName }) => useAutosave({ snapshot: snapshot(fileName, fileName === "old.ink" ? "Old" : "New"), debounceMs: 10, onSave }), { initialProps: { fileName: "old.ink" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    rerender({ fileName: "new.ink" });
    await act(async () => { resolveOld(); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(onSave.mock.calls).toEqual([[snapshot("old.ink", "Old")], [snapshot("new.ink", "New")]]);
    expect(result.current.saveState).toBe("saved");
  });

  it("keeps disabled state and does not start a corrective write when saving is disabled", async () => {
    vi.useFakeTimers();
    disableBroadcastChannel();
    let resolveFirst!: () => void;
    const onSave = vi.fn(({ content }: SaveSnapshot) => content === "First" ? new Promise<void>((resolve) => { resolveFirst = resolve; }) : Promise.resolve());
    const { result, rerender } = renderHook(({ content, enabled }) => useAutosave({ snapshot: snapshot("story.ink", content), enabled, debounceMs: 10, onSave }), { initialProps: { content: "First", enabled: true } });
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    rerender({ content: "Latest", enabled: false });
    expect(result.current.saveState).toBe("disabled");
    await act(async () => { resolveFirst(); await Promise.resolve(); await Promise.resolve(); });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(result.current.saveState).toBe("disabled");
  });
});
