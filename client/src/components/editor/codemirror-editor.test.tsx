import { insertNewlineKeepIndent } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CodeMirrorEditor } from "./codemirror-editor";

vi.mock("@/components/theme-provider", () => ({
  useTheme: () => ({ effectiveTheme: "light" }),
}));

it("holds the edited line through spaces and releases it on navigation, Enter, or blur", () => {
  const onEditingLineChange = vi.fn();
  const onEditCommit = vi.fn();
  const onChange = vi.fn();
  render(
    <CodeMirrorEditor
      value={"    ->\nNext line"}
      onChange={onChange}
      onEditCommit={onEditCommit}
      onEditingLineChange={onEditingLineChange}
      errors={[]}
      fileId="story.ink"
      documentId="story"
      fileName="story.ink"
      showHeader={false}
    />,
  );
  const input = screen.getByRole("textbox", { name: "Ink editor for story.ink" });
  const view = EditorView.findFromDOM(input)!;
  act(() => view.focus());

  const type = (text: string) => {
    act(() => view.dispatch({
      ...view.state.replaceSelection(text),
      userEvent: "input.type",
    }));
  };
  act(() => view.dispatch({ selection: { anchor: view.state.doc.line(1).to } }));
  type(" ");
  expect(onEditingLineChange).toHaveBeenLastCalledWith(1);

  act(() => view.dispatch({ selection: { anchor: view.state.doc.line(2).from } }));
  expect(onEditingLineChange).toHaveBeenLastCalledWith(null);

  act(() => view.dispatch({ selection: { anchor: view.state.doc.line(1).to } }));
  type("target");
  expect(onEditingLineChange).toHaveBeenLastCalledWith(1);
  act(() => { insertNewlineKeepIndent(view); });
  expect(view.state.doc.line(2).text).toBe("    ");
  expect(onEditingLineChange).toHaveBeenLastCalledWith(null);
  expect(onEditCommit).toHaveBeenLastCalledWith("newline");
  expect(onChange).toHaveBeenLastCalledWith(view.state.doc.toString());

  onEditCommit.mockClear();
  type("\n  ");
  expect(onEditCommit).toHaveBeenCalledExactlyOnceWith("newline");
  expect(onEditingLineChange).toHaveBeenLastCalledWith(null);
  expect(onChange).toHaveBeenLastCalledWith(view.state.doc.toString());

  type("*");
  expect(onEditingLineChange).toHaveBeenLastCalledWith(3);
  act(() => input.blur());
  expect(onEditingLineChange).toHaveBeenLastCalledWith(null);
});
