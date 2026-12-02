import { RangeSet, RangeSetBuilder, StateField, type EditorState } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, GutterMarker, gutterLineClass } from "@codemirror/view";
import { forEachDiagnostic } from "@codemirror/lint";

type RowSeverity = "error" | "warning";

class DiagnosticRowGutterMarker extends GutterMarker {
  constructor(readonly elementClass: string) {
    super();
  }

  eq(other: GutterMarker) {
    return other instanceof DiagnosticRowGutterMarker && other.elementClass === this.elementClass;
  }
}

const gutterMarkers: Record<RowSeverity, GutterMarker> = {
  error: new DiagnosticRowGutterMarker("cm-diagnosticRow-error"),
  warning: new DiagnosticRowGutterMarker("cm-diagnosticRow-warning"),
};

const lineDecorations: Record<RowSeverity, Decoration> = {
  error: Decoration.line({ class: "cm-diagnosticRow-error" }),
  warning: Decoration.line({ class: "cm-diagnosticRow-warning" }),
};

interface DiagnosticRows {
  lines: DecorationSet;
  gutter: RangeSet<GutterMarker>;
}

function computeRows(state: EditorState): DiagnosticRows {
  // Worst severity per line start; info and hints stay underline-only.
  const rows = new Map<number, RowSeverity>();
  forEachDiagnostic(state, (diagnostic, from) => {
    if (diagnostic.severity !== "error" && diagnostic.severity !== "warning") return;
    const lineStart = state.doc.lineAt(from).from;
    if (rows.get(lineStart) === "error") return;
    rows.set(lineStart, diagnostic.severity);
  });

  const lines = new RangeSetBuilder<Decoration>();
  const gutter = new RangeSetBuilder<GutterMarker>();
  for (const lineStart of Array.from(rows.keys()).sort((a, b) => a - b)) {
    const severity = rows.get(lineStart)!;
    lines.add(lineStart, lineStart, lineDecorations[severity]);
    gutter.add(lineStart, lineStart, gutterMarkers[severity]);
  }

  return { lines: lines.finish(), gutter: gutter.finish() };
}

/**
 * Tints the whole row of a line with an error or warning, gutter included,
 * so the line number reads as part of the flagged line (VS Code style)
 * instead of relying on a separate marker column.
 */
export const diagnosticRows = StateField.define<DiagnosticRows>({
  create: computeRows,
  update(value, transaction) {
    if (!transaction.docChanged && transaction.effects.length === 0) return value;
    return computeRows(transaction.state);
  },
  provide: (field) => [
    EditorView.decorations.from(field, (rows) => rows.lines),
    gutterLineClass.from(field, (rows) => rows.gutter),
  ],
});
