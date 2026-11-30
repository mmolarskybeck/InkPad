import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  DomainMigrationDialog,
  isLegacyShadowboxHost,
  NEW_INKPAD_URL,
} from "./domain-migration-dialog";

describe("isLegacyShadowboxHost", () => {
  it("matches shadowbox.games hosts only", () => {
    expect(isLegacyShadowboxHost("inkpad.shadowbox.games")).toBe(true);
    expect(isLegacyShadowboxHost("shadowbox.games")).toBe(true);
    expect(isLegacyShadowboxHost("inkpad.moretta.dev")).toBe(false);
    expect(isLegacyShadowboxHost("localhost")).toBe(false);
    expect(isLegacyShadowboxHost("notshadowbox.games")).toBe(false);
  });
});

describe("DomainMigrationDialog", () => {
  it("shows export all and project manager actions when projects exist", async () => {
    const user = userEvent.setup();
    const onOpenProjectManager = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <DomainMigrationDialog
        open
        projects={[
          { name: "a.ink", content: "Hello", lastModified: 1 },
          { name: "b.ink", content: "World", lastModified: 2 },
        ]}
        onOpenChange={onOpenChange}
        onOpenProjectManager={onOpenProjectManager}
      />,
    );

    expect(screen.getByText("InkPad has moved to inkpad.moretta.dev")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /export all 2 projects/i })).toBeInTheDocument();

    const newSiteLink = screen.getByRole("link", { name: /go to inkpad\.moretta\.dev/i });
    expect(newSiteLink).toHaveAttribute("href", NEW_INKPAD_URL);

    await user.click(screen.getByRole("button", { name: /open project manager/i }));
    expect(onOpenProjectManager).toHaveBeenCalledTimes(1);
  });

  it("hides export all button when there are no saved projects", () => {
    render(
      <DomainMigrationDialog
        open
        projects={[]}
        onOpenChange={vi.fn()}
        onOpenProjectManager={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /export/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /open project manager/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /go to inkpad\.moretta\.dev/i })).toBeInTheDocument();
  });
});
