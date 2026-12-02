import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { CodeMirrorEditorHandle } from "@/components/editor/codemirror-editor";
import { FileOperations } from "@/lib/file-operations";
import type { SaveSnapshot } from "./use-autosave";

export function useEditorSourceBuffer(
  editorRef: RefObject<CodeMirrorEditorHandle>,
  source: string,
) {
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRecoveryRef = useRef<{
    getSnapshot: () => SaveSnapshot;
    previousStorageKey: string | null;
  } | null>(null);

  const cancelPendingRecoveryDraft = useCallback(() => {
    if (recoveryTimerRef.current !== null) {
      clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }
    pendingRecoveryRef.current = null;
  }, []);

  const flushRecoveryDraft = useCallback(() => {
    const draft = pendingRecoveryRef.current;
    cancelPendingRecoveryDraft();
    if (!draft) return;
    const { fileName, content, settings } = draft.getSnapshot();
    FileOperations.saveRecoveryDraft(fileName, content, settings, draft.previousStorageKey);
  }, [cancelPendingRecoveryDraft]);

  const scheduleRecoveryDraft = useCallback((getSnapshot: () => SaveSnapshot, previousStorageKey: string | null) => {
    cancelPendingRecoveryDraft();
    pendingRecoveryRef.current = { getSnapshot, previousStorageKey };
    recoveryTimerRef.current = setTimeout(flushRecoveryDraft, 500);
  }, [cancelPendingRecoveryDraft, flushRecoveryDraft]);

  const getCurrentSource = useCallback(() => editorRef.current?.getValue() ?? source, [editorRef, source]);

  useEffect(() => {
    const flushAll = () => {
      editorRef.current?.flushChanges();
      flushRecoveryDraft();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushAll();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", flushAll);
    window.addEventListener("beforeunload", flushAll);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", flushAll);
      window.removeEventListener("beforeunload", flushAll);
      flushAll();
    };
  }, [editorRef, flushRecoveryDraft]);

  return { cancelPendingRecoveryDraft, getCurrentSource, scheduleRecoveryDraft };
}
