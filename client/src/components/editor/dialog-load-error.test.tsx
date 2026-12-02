import { Suspense, useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { lazyDialog } from "./dialog-load-error";

it("keeps the editor available when an optional dialog fails to load", async () => {
  const load = vi.fn(async () => {
    throw new Error("Failed to fetch dynamically imported module");
  });
  const ExportDialog = lazyDialog(load, "Could not open HTML export");

  function Workspace() {
    const [open, setOpen] = useState(false);
    const [hasOpened, setHasOpened] = useState(false);
    return (
      <>
        <textarea aria-label="Story source" defaultValue="First line" />
        <button onClick={() => {
          setHasOpened(true);
          setOpen(true);
        }}>Export HTML</button>
        {hasOpened && (
          <Suspense fallback={null}>
            <ExportDialog open={open} onOpenChange={setOpen} />
          </Suspense>
        )}
      </>
    );
  }

  const user = userEvent.setup();
  render(<Workspace />);
  expect(load).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "Export HTML" }));
  expect(await screen.findByRole("dialog", { name: "Could not open HTML export" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Back to editor" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.type(screen.getByRole("textbox", { name: "Story source" }), " continues");
  expect(screen.getByRole("textbox", { name: "Story source" })).toHaveValue("First line continues");

  await user.click(screen.getByRole("button", { name: "Export HTML" }));
  expect(await screen.findByRole("dialog")).toBeVisible();
  expect(load).toHaveBeenCalledOnce();
});
