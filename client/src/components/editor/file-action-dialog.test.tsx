import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FileActionDialog } from "./file-action-dialog";

describe("FileActionDialog", () => {
  it("clarifies that Save a copy creates another browser copy", () => {
    render(
      <FileActionDialog mode="save-as" initialName="Garden.ink" onOpenChange={vi.fn()} onConfirm={vi.fn()} />,
    );

    expect(screen.getByRole("heading", { name: "Save a copy…" })).toBeInTheDocument();
    expect(screen.getByText("Create a separate copy in this browser. The story title will stay unchanged.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save copy" })).toBeInTheDocument();
  });
});
