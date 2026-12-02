import { useRef, useEffect, useCallback, useState, useMemo } from "react";
import {
  AutosaveLeaderCoordinator,
  createAutosaveTabId,
  type AutosaveChannel,
} from "@/lib/autosave-leader";
import { debounce } from "@/lib/debounce";
import type { StoredStorySettings } from "@/lib/file-operations";

export type SaveState = "dirty" | "saving" | "saved" | "error" | "disabled";

export interface SaveSnapshot {
  projectId: string;
  fileName: string;
  content: string;
  settings?: StoredStorySettings;
}

export function sameSaveSnapshot(saved: SaveSnapshot | null, desired: SaveSnapshot): boolean {
  return saved !== null
    && saved.projectId === desired.projectId
    && saved.fileName === desired.fileName
    && saved.content === desired.content
    && (saved.settings === desired.settings || JSON.stringify(saved.settings) === JSON.stringify(desired.settings));
}

interface AutosaveOptions {
  snapshot: SaveSnapshot;
  onSave: (snapshot: SaveSnapshot) => Promise<void>;
  initialSavedSnapshot?: SaveSnapshot;
  debounceMs?: number;
  checkpointMs?: number;
  enabled?: boolean;
}

export function useAutosave({
  snapshot,
  onSave,
  initialSavedSnapshot,
  debounceMs = 1500,
  checkpointMs = 300000,
  enabled = true,
}: AutosaveOptions) {
  const { fileName } = snapshot;
  const [saveState, setSaveState] = useState<SaveState>(() => {
    if (!enabled) return "disabled";
    return sameSaveSnapshot(initialSavedSnapshot ?? null, snapshot) ? "saved" : "dirty";
  });
  const [isLeader, setIsLeader] = useState(() => typeof BroadcastChannel === "undefined");
  const isLeaderRef = useRef(isLeader);
  const [tabId] = useState(createAutosaveTabId);
  const savedRef = useRef(initialSavedSnapshot ?? null);
  const desiredRef = useRef(snapshot);
  const renderedRef = useRef(snapshot);
  const inFlightRef = useRef<{ snapshot: SaveSnapshot; result: Promise<boolean> } | null>(null);
  const sessionRef = useRef(0);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  if (!sameSaveSnapshot(renderedRef.current, snapshot)) {
    renderedRef.current = snapshot;
    desiredRef.current = snapshot;
  }
  const renderedSnapshot = renderedRef.current;

  useEffect(() => {
    const updateLeadership = (leader: boolean) => {
      isLeaderRef.current = leader;
      setIsLeader(leader);
    };
    if (typeof BroadcastChannel === "undefined") {
      updateLeadership(true);
      return;
    }

    updateLeadership(false);
    const coordinator = new AutosaveLeaderCoordinator({
      tabId,
      channel: new BroadcastChannel(`inkpad/${fileName}`) as AutosaveChannel,
      onLeadershipChange: updateLeadership,
    });
    coordinator.start();
    return () => coordinator.stop();
  }, [fileName, tabId]);

  const isSnapshotSaved = useCallback((candidate: SaveSnapshot) => (
    inFlightRef.current === null && sameSaveSnapshot(savedRef.current, candidate)
  ), []);

  const performSave = useCallback(async (manualProjectId?: string): Promise<boolean> => {
    const requestedSession = sessionRef.current;
    let forceWrite = manualProjectId !== undefined && inFlightRef.current === null;
    while (enabledRef.current && (isLeaderRef.current || manualProjectId !== undefined)) {
      const target = desiredRef.current;
      if (manualProjectId !== undefined && (
        target.projectId !== manualProjectId || sessionRef.current !== requestedSession
      )) return false;

      const pending = inFlightRef.current;
      if (pending) {
        if (!await pending.result && sameSaveSnapshot(pending.snapshot, desiredRef.current)) return false;
        continue;
      }

      if (!forceWrite && sameSaveSnapshot(savedRef.current, target)) {
        setSaveState("saved");
        return true;
      }

      forceWrite = false;
      setSaveState("saving");
      const writeSession = sessionRef.current;
      const write = onSaveRef.current(target).then(() => {
        if (sessionRef.current === writeSession) savedRef.current = target;
        return true;
      }, (error: unknown) => {
        console.error("Autosave failed:", error);
        return false;
      });
      inFlightRef.current = { snapshot: target, result: write };
      const succeeded = await write;
      inFlightRef.current = null;

      if (!enabledRef.current) {
        setSaveState("disabled");
      } else if (sameSaveSnapshot(savedRef.current, desiredRef.current)) {
        setSaveState("saved");
      } else {
        setSaveState(!succeeded && writeSession === sessionRef.current ? "error" : "dirty");
      }
      if (!succeeded && sameSaveSnapshot(target, desiredRef.current)) return false;
    }
    return false;
  }, []);

  const saveNow = useCallback((latest = desiredRef.current) => {
    desiredRef.current = latest;
    return performSave(latest.projectId);
  }, [performSave]);

  const activateSnapshot = useCallback((next: SaveSnapshot, persisted: boolean) => {
    sessionRef.current += 1;
    desiredRef.current = next;
    savedRef.current = persisted ? next : null;
    setSaveState(!enabledRef.current ? "disabled" : persisted ? "saved" : "dirty");
  }, []);

  const debouncedSave = useMemo(() => debounce(() => {
    void performSave();
  }, debounceMs), [debounceMs, performSave]);

  useEffect(() => {
    const dirty = !sameSaveSnapshot(savedRef.current, desiredRef.current);
    setSaveState(!enabled ? "disabled" : inFlightRef.current ? "saving" : dirty ? "dirty" : "saved");
    if (enabled && isLeader && dirty) debouncedSave();
    return () => debouncedSave.cancel();
  }, [renderedSnapshot, enabled, isLeader, debouncedSave]);

  useEffect(() => {
    if (!enabled || !isLeader) return;

    const checkpoint = setInterval(() => {
      if (!sameSaveSnapshot(savedRef.current, desiredRef.current)) void performSave();
    }, checkpointMs);
    const flush = () => debouncedSave.flush();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      clearInterval(checkpoint);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, [checkpointMs, debouncedSave, enabled, isLeader, performSave]);

  return { saveState, isLeader, isSnapshotSaved, saveNow, activateSnapshot };
}
