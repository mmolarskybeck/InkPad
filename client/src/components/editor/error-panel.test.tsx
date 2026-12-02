import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { EditorDiagnostic } from "@/types/editor-diagnostic";
import { ErrorPanel } from "./error-panel";

it("shows compiler context and navigates to the original problem", async () => {
  const onErrorClick = vi.fn();
  const user = userEvent.setup();
  const hint = {
    message: "Choices must start on their own line.",
    example: "Open.\n+ [Go inside] -> inside",
  };
  const error: EditorDiagnostic = {
    fileId: "chapters/opening.ink",
    line: 2,
    column: 7,
    message: "Divert target not found: '-> inside'",
    source: "inkjs",
    type: "error",
    hint,
  };

  render(
    <TooltipProvider>
      <ErrorPanel errors={[error]} compileStatus="error" onErrorClick={onErrorClick} />
    </TooltipProvider>,
  );

  const problem = screen.getByRole("button", { name: /chapters\/opening\.ink:2:7/ });
  expect(within(problem).getByText(error.message)).toBeInTheDocument();
  expect(within(problem).getByText(hint.message)).toBeInTheDocument();
  expect(problem.querySelector("code")?.textContent).toBe(hint.example);
  await user.click(problem);
  expect(onErrorClick.mock.calls[0]?.[0]).toBe(error);
});
