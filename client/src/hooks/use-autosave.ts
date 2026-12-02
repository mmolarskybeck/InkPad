import { useRef, useEffect, useCallback, useState, useMemo } from 'react';
import {
  AutosaveLeaderCoordinator,
  createAutosaveTabId,
  type AutosaveChannel,
} from '@/lib/autosave-leader';
import { debounce } from "@/lib/debounce";

export type SaveState = "dirty" | "saving" | "saved" | "error" | "disabled";

export interface AutosaveOptions {
  fileName: string;
  content: string;
  onSave: (fileName: string, content: string) => Promise<void>;
  initialSavedSnapshot?: { fileName: string; content: string; lastSavedAt?: number };
  debounceMs?: number;
  checkpointMs?: number;
  enabled?: boolean;
}

export interface AutosaveStatus {
  saveState: SaveState;
  lastSavedAt: number | null;
  isLeader: boolean;
  saveNow: () => Promise<boolean>;
  markSaved: (fileName: string, content: string) => void;
}

export function useAutosave(options: AutosaveOptions): AutosaveStatus {
  const {
    fileName,
    content,
    onSave,
    initialSavedSnapshot,
    debounceMs = 1500,
    checkpointMs = 300000, // 5 minutes
    enabled = true,
  } = options;

  // Only an exact, already-persisted startup snapshot suppresses the initial
  // write. Samples, recovery drafts, and content mismatches still save normally.
  const hasInitialSavedSnapshot = initialSavedSnapshot?.fileName === fileName && initialSavedSnapshot.content === content;
  const [saveState, setSaveState] = useState<SaveState>(!enabled ? "disabled" : hasInitialSavedSnapshot ? "saved" : "dirty");
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(hasInitialSavedSnapshot ? initialSavedSnapshot.lastSavedAt ?? null : null);
  const [isLeader, setIsLeader] = useState(
    () => typeof BroadcastChannel === "undefined"
  );
  
  // Refs for tracking state
  const savedContentByFileRef = useRef(new Map<string, string>(hasInitialSavedSnapshot ? [[fileName, content]] : []));
  const desiredRef = useRef({ fileName, content });
  desiredRef.current = { fileName, content };
  const inFlightRef = useRef<Promise<boolean> | null>(null);
  const checkpointTimerRef = useRef<NodeJS.Timeout>();
  const isLeaderRef = useRef(isLeader);
  const tabIdRef = useRef(createAutosaveTabId());
  const isUnloadingRef = useRef(false);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const updateLeadership = useCallback((nextIsLeader: boolean) => {
    isLeaderRef.current = nextIsLeader;
    setIsLeader(nextIsLeader);
  }, []);

  // Initialize leadership and broadcast channel
  useEffect(() => {
    if (!fileName) return;

    if (typeof BroadcastChannel === "undefined") {
      updateLeadership(true);
      return;
    }

    updateLeadership(false);
    const coordinator = new AutosaveLeaderCoordinator({
      tabId: tabIdRef.current,
      channel: new BroadcastChannel(`inkpad/${fileName}`) as AutosaveChannel,
      onLeadershipChange: updateLeadership,
    });
    coordinator.start();
    return () => coordinator.stop();
  }, [fileName, updateLeadership]);

  // Perform the actual save operation
  const performSave = useCallback(async (forceWrite = false, allowFollower = forceWrite): Promise<boolean> => {
    if (!enabledRef.current || (!allowFollower && !isLeaderRef.current)) return false;
    if (inFlightRef.current) {
      const priorResult = await inFlightRef.current;
      if (!priorResult) return false;
      // An edit or file switch may have happened while the old write was in
      // flight. Drain the latest desired snapshot before reporting success.
      const desired = desiredRef.current;
      if (savedContentByFileRef.current.get(desired.fileName) !== desired.content) {
        return performSave(false, allowFollower);
      }
      return true;
    }

    const desired = desiredRef.current;
    const persistedContent = savedContentByFileRef.current.get(desired.fileName);
    if (!forceWrite && persistedContent === desired.content) {
      setSaveState("saved");
      return true;
    }

    setSaveState("saving");
    let writeSucceeded = false;
    const write = (async (): Promise<boolean> => {
      try {
        await onSaveRef.current(desired.fileName, desired.content);
        writeSucceeded = true;
        savedContentByFileRef.current.set(desired.fileName, desired.content);
        setLastSavedAt(Date.now());
        const latest = desiredRef.current;
        if (!enabledRef.current) {
          setSaveState("disabled");
        } else if (savedContentByFileRef.current.get(latest.fileName) === latest.content) {
          setSaveState("saved");
        } else {
          // Serialize a corrective write after the older write. This also
          // handles reverting to the previous content while a write is pending.
          setSaveState("dirty");
        }
        return true;
      } catch (error) {
        console.error('❌ Autosave failed:', error);
        setSaveState(enabledRef.current ? "error" : "disabled");
        return false;
      }
    })();
    inFlightRef.current = write;
    try {
      return await write;
    } finally {
      if (inFlightRef.current === write) {
        inFlightRef.current = null;
        const latest = desiredRef.current;
        if (writeSucceeded && enabledRef.current && savedContentByFileRef.current.get(latest.fileName) !== latest.content && (isLeaderRef.current || allowFollower)) {
          return await performSaveRef.current(false, allowFollower);
        }
      }
    }
  }, []);

  const performSaveRef = useRef(performSave);
  useEffect(() => { performSaveRef.current = performSave; }, [performSave]);

  const debouncedSave = useMemo(
    () => debounce(() => {
      if (isLeaderRef.current) void performSaveRef.current();
    }, debounceMs),
    [debounceMs]
  );

  // Manual save function (works even for non-leaders)
  const saveNow = useCallback(async (): Promise<boolean> => {
    return performSave(true);
  }, [performSave]);

  const markSaved = useCallback((savedFileName: string, savedContent: string) => {
    savedContentByFileRef.current.set(savedFileName, savedContent);
    setLastSavedAt(Date.now());
    const current = desiredRef.current;
    setSaveState(!enabledRef.current ? "disabled" : current.fileName === savedFileName && current.content === savedContent
      ? inFlightRef.current ? "saving" : "saved"
      : "dirty");
  }, []);

  const scheduleSave = useCallback(() => {
    if (!enabledRef.current) { setSaveState("disabled"); return; }
    setSaveState("dirty");

    if (!isLeaderRef.current) return;

    debouncedSave();
  }, [enabled, debouncedSave]);

  // A fileName change re-runs leader election (new BroadcastChannel), which
  // can swallow a save scheduled while leadership was pending. Re-kick the
  // save once leadership lands with unsaved changes outstanding.
  useEffect(() => {
    if (isLeader && saveState === "dirty") {
      debouncedSave();
    }
  }, [debouncedSave, isLeader, saveState]);

  // Schedule save when content changes
  useEffect(() => {
    if (!enabled) {
      debouncedSave.cancel();
      setSaveState("disabled");
      return;
    }
    if (!fileName || content === undefined) return;
    
    const matchesSavedContent = savedContentByFileRef.current.get(fileName) === content;

    if (!matchesSavedContent) {
      scheduleSave();
    } else {
      debouncedSave.cancel();
      setSaveState(!enabled ? "disabled" : inFlightRef.current ? "saving" : "saved");
    }
  }, [content, debouncedSave, enabled, fileName, scheduleSave]);

  // Periodic checkpoint saves
  useEffect(() => {
    if (!isLeader || !fileName) return;

    checkpointTimerRef.current = setInterval(() => {
      if (savedContentByFileRef.current.get(fileName) !== content) {
        performSave();
      }
    }, checkpointMs);

    return () => {
      if (checkpointTimerRef.current) {
        clearInterval(checkpointTimerRef.current);
      }
    };
  }, [isLeader, fileName, content, checkpointMs, performSave]);

  // Lifecycle saves (tab switch, page close)
  useEffect(() => {
    if (!isLeader) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && !isUnloadingRef.current) {
        debouncedSave.flush();
      }
    };

    const handleBeforeUnload = () => {
      isUnloadingRef.current = true;
      debouncedSave.flush();
    };

    const handlePageHide = () => {
      debouncedSave.flush();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [isLeader, debouncedSave]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      debouncedSave.cancel();
      if (checkpointTimerRef.current) clearInterval(checkpointTimerRef.current);
    };
  }, [debouncedSave]);

  return {
    saveState,
    lastSavedAt,
    isLeader,
    saveNow,
    markSaved
  };
}
