import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FileActionDialog } from "./file-action-dialog";

describe("FileActionDialog", () => {
  it("asks for a project name and explains that the copied Ink filename follows it", () => {
    render(
      <FileActionDialog mode="duplicate-project" initialName="Garden (copy)" onOpenChange={vi.fn()} onConfirm={vi.fn()} />,
    );

    expect(screen.getByRole("heading", { name: "Duplicate project" })).toBeInTheDocument();
    expect(screen.getByText(/The copied Ink file follows the new project name/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Project name" })).toHaveValue("Garden (copy)");
    expect(screen.queryByText(".ink")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Duplicate project" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("keeps the entered project name and hides the browser storage extension", () => {
    const onConfirm = vi.fn();
    render(
      <FileActionDialog mode="duplicate-project" initialName="Garden (copy)" extension=".inkpad" onOpenChange={vi.fn()} onConfirm={onConfirm} />,
    );

    expect(screen.getByText("Create a separate copy of this project and all its files in your browser.")).toBeInTheDocument();
    const input = screen.getByRole("textbox", { name: "Project name" });
    expect(input).toHaveValue("Garden (copy)");
    expect(screen.queryByText(".inkpad")).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: "Revised: Garden.ink" } });
    fireEvent.click(screen.getByRole("button", { name: "Duplicate project" }));
    expect(onConfirm).toHaveBeenCalledWith("Revised: Garden.ink");
  });
});
