import type { EditorState } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import type { Action, Diagnostic } from "@codemirror/lint";
import type { EditorView } from "@codemirror/view";
import { lineNumberToOffset } from "@/editor/codemirror/coordinates";
import {
  EMPTY_CHOICE_CODE,
  LOOSE_END_CODE,
  UNASSIGNABLE_VARIABLE_CODE,
  UNRESOLVED_DIVERT_CODE,
  UNRESOLVED_FUNCTION_CODE,
  UNRESOLVED_VARIABLE_CODE,
} from "@/inkLanguage/diagnosticAdapter";
import { MISSING_STARTING_DIVERT_CODE } from "@/inkLanguage/inkDiagnostics";
import type { InkSymbol } from "@/inkLanguage/inkSymbols";
import {
  getAddEmptyChoicePlaceholderEdit,
  getAddLooseEndDivertEdit,
  getCreateMissingFunctionEdit,
  getDeclareGlobalVariableEdit,
  getDeclareTempVariableEdit,
  getDivertTargetRange,
  getFunctionCallArity,
  getMissingStartingDivertEdit,
  getUnresolvedDivertFixes,
  type InkQuickFix,
  type InkTextEdit,
} from "@/inkLanguage/quickFixes";
import type { EditorDiagnostic } from "@/types/editor-diagnostic";
import { getEditorDiagnosticSeverity } from "@/types/editor-diagnostic";

export interface CodeMirrorDiagnosticOptions {
  activeFileId?: string;
  symbols?: InkSymbol[];
}

function getDiagnosticLine(diagnostic: EditorDiagnostic) {
  return "range" in diagnostic ? diagnostic.range.startLineNumber : diagnostic.line;
}

function getDiagnosticStartColumn(diagnostic: EditorDiagnostic) {
  return "range" in diagnostic ? diagnostic.range.startColumn : diagnostic.column ?? 1;
}

function getDiagnosticEndColumn(diagnostic: EditorDiagnostic) {
  if ("range" in diagnostic) return diagnostic.range.endColumn;
  if (diagnostic.column) return diagnostic.column + 10;
  return Number.MAX_SAFE_INTEGER;
}

function isActiveFileDiagnostic(diagnostic: EditorDiagnostic, activeFileId?: string) {
  if (diagnostic.source === "inkjs" && diagnostic.locationUnknown) return false;
  return !activeFileId || !diagnostic.fileId || diagnostic.fileId === activeFileId;
}

function getMissingStartingDivertActions(diagnostic: EditorDiagnostic): readonly Action[] | undefined {
  if (!("code" in diagnostic) || diagnostic.code !== MISSING_STARTING_DIVERT_CODE) {
    return undefined;
  }

  return [{
    name: `Start at ${diagnostic.target}`,
    apply(view) {
      const edit = getMissingStartingDivertEdit(diagnostic.target);
      view.dispatch({
        changes: edit,
        selection: { anchor: edit.from + edit.insert.length },
        scrollIntoView: true,
        annotations: isolateHistory.of("full"),
        userEvent: "input.quickfix",
      });
      view.focus();
    },
  }];
}

export function applyQuickFixEdit(view: EditorView, edit: InkTextEdit) {
  view.dispatch({
    changes: edit,
    selection: { anchor: edit.from + edit.insert.length },
    scrollIntoView: true,
    annotations: isolateHistory.of("full"),
    userEvent: "input.quickfix",
  });
  view.focus();
}

function toCodeMirrorActions(source: string, fixes: InkQuickFix[]): readonly Action[] | undefined {
  if (fixes.length === 0) return undefined;

  return fixes.map(({ label, edit }) => ({
    name: label,
    apply(view) {
      if (view.state.doc.toString() !== source) return;
      applyQuickFixEdit(view, edit);
    },
  }));
}

function getUnresolvedDivertActions(
  source: string,
  diagnostic: EditorDiagnostic,
  options: CodeMirrorDiagnosticOptions,
): readonly Action[] | undefined {
  if (!("code" in diagnostic) || diagnostic.code !== UNRESOLVED_DIVERT_CODE || !diagnostic.targetName || diagnostic.hint) {
    return undefined;
  }

  return toCodeMirrorActions(source, getUnresolvedDivertFixes(
    source, getDiagnosticLine(diagnostic), diagnostic.targetName, options.symbols ?? [], options.activeFileId,
  ));
}

function getEmptyChoiceActions(
  state: EditorState,
  diagnostic: EditorDiagnostic,
): readonly Action[] | undefined {
  if (!("code" in diagnostic) || diagnostic.code !== EMPTY_CHOICE_CODE) {
    return undefined;
  }

  const existingEdit = getAddEmptyChoicePlaceholderEdit(
    state.doc.toString(),
    getDiagnosticLine(diagnostic),
  );
  if (!existingEdit) return undefined;

  return [{
    name: "Add placeholder choice text",
    apply(view) {
      const edit = getAddEmptyChoicePlaceholderEdit(
        view.state.doc.toString(),
        getDiagnosticLine(diagnostic),
      );
      if (!edit) return;

      view.dispatch({
        changes: edit,
        selection: { anchor: edit.from + edit.insert.length },
        scrollIntoView: true,
        annotations: isolateHistory.of("full"),
        userEvent: "input.quickfix",
      });
      view.focus();
    },
  }];
}

function getVariableActions(diagnostic: EditorDiagnostic): readonly Action[] | undefined {
  if (
    !("code" in diagnostic)
    || (diagnostic.code !== UNRESOLVED_VARIABLE_CODE && diagnostic.code !== UNASSIGNABLE_VARIABLE_CODE)
    || !diagnostic.variableName
  ) {
    return undefined;
  }

  const name = diagnostic.variableName;
  const lineNumber = getDiagnosticLine(diagnostic);

  return [
    {
      name: `Declare VAR ${name}`,
      apply(view) {
        const edit = getDeclareGlobalVariableEdit(view.state.doc.toString(), name);
        if (!edit) return;

        view.dispatch({
          changes: edit,
          selection: { anchor: edit.from + edit.insert.length },
          scrollIntoView: true,
          annotations: isolateHistory.of("full"),
          userEvent: "input.quickfix",
        });
        view.focus();
      },
    },
    {
      name: `Declare temp ${name}`,
      apply(view) {
        const edit = getDeclareTempVariableEdit(view.state.doc.toString(), lineNumber, name);
        if (!edit) return;

        view.dispatch({
          changes: edit,
          selection: { anchor: edit.from + edit.insert.length },
          scrollIntoView: true,
          annotations: isolateHistory.of("full"),
          userEvent: "input.quickfix",
        });
        view.focus();
      },
    },
  ];
}

function getLooseEndActions(source: string, diagnostic: EditorDiagnostic): readonly Action[] | undefined {
  if (!("code" in diagnostic) || diagnostic.code !== LOOSE_END_CODE) return undefined;

  const fixes = (["END", "DONE"] as const).flatMap((target) => {
    const edit = getAddLooseEndDivertEdit(source, getDiagnosticLine(diagnostic), target);
    return edit ? [{ label: `Add -> ${target}`, edit }] : [];
  });
  return toCodeMirrorActions(source, fixes);
}

function getUnresolvedFunctionActions(
  state: EditorState,
  diagnostic: EditorDiagnostic,
): readonly Action[] | undefined {
  if (!("code" in diagnostic) || diagnostic.code !== UNRESOLVED_FUNCTION_CODE || !diagnostic.targetName) {
    return undefined;
  }

  const name = diagnostic.targetName;
  const lineNumber = getDiagnosticLine(diagnostic);
  const line = state.doc.line(Math.min(Math.max(lineNumber, 1), state.doc.lines));
  const arity = getFunctionCallArity(line.text, name);

  return [{
    name: `Create function ${name}`,
    apply(view) {
      const edit = getCreateMissingFunctionEdit(view.state.doc.toString(), name, arity);
      if (!edit) return;

      view.dispatch({
        changes: edit,
        selection: { anchor: edit.from + edit.insert.length },
        scrollIntoView: true,
        annotations: isolateHistory.of("full"),
        userEvent: "input.quickfix",
      });
      view.focus();
    },
  }];
}

function getDiagnosticActions(
  state: EditorState,
  source: string,
  diagnostic: EditorDiagnostic,
  options: CodeMirrorDiagnosticOptions,
): readonly Action[] | undefined {
  return getMissingStartingDivertActions(diagnostic)
    ?? getEmptyChoiceActions(state, diagnostic)
    ?? getUnresolvedDivertActions(source, diagnostic, options)
    ?? getVariableActions(diagnostic)
    ?? getLooseEndActions(source, diagnostic)
    ?? getUnresolvedFunctionActions(state, diagnostic);
}

export function toCodeMirrorDiagnostics(
  state: EditorState,
  diagnostics: EditorDiagnostic[],
  options: CodeMirrorDiagnosticOptions = {},
): Diagnostic[] {
  const source = state.doc.toString();
  return diagnostics
    .filter((diagnostic) => isActiveFileDiagnostic(diagnostic, options.activeFileId))
    .map((diagnostic) => {
      const lineNumber = getDiagnosticLine(diagnostic);
      const startColumn = getDiagnosticStartColumn(diagnostic);
      const endColumn = getDiagnosticEndColumn(diagnostic);
      const line = state.doc.line(Math.min(Math.max(lineNumber, 1), state.doc.lines));
      // A missing divert target is the name alone: underline just that, not the
      // whole line (compiler errors often arrive without a column).
      const targetRange = "code" in diagnostic && diagnostic.code === UNRESOLVED_DIVERT_CODE && diagnostic.targetName
        ? getDivertTargetRange(source, lineNumber, diagnostic.targetName)
        : null;
      const from = targetRange?.from ?? lineNumberToOffset(state.doc, lineNumber, startColumn);
      const to = targetRange?.to
        ?? Math.max(from, Math.min(lineNumberToOffset(state.doc, lineNumber, endColumn), line.to));
      const severity = getEditorDiagnosticSeverity(diagnostic);
      const actions = getDiagnosticActions(state, source, diagnostic, options);
      const hint = "hint" in diagnostic ? diagnostic.hint : undefined;

      return {
        from,
        to: to === from ? Math.min(from + 1, state.doc.length) : to,
        severity: severity === "hint" ? "hint" : severity,
        message: diagnostic.message,
        source: diagnostic.source,
        ...(hint ? {
          renderMessage(view) {
            const doc = view.dom.ownerDocument;
            const message = doc.createElement("span");
            message.append(diagnostic.message, doc.createElement("br"), hint.message);
            if (hint.example) {
              const example = doc.createElement("code");
              example.className = "cm-diagnostic-example";
              example.textContent = hint.example;
              message.append(example);
            }
            return message;
          },
        } : {}),
        ...(actions ? { actions } : {}),
      };
    });
}
