import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { NEW_INKPAD_URL } from "@/lib/domain-migration";
import { LegacyDomainBanner } from "./legacy-domain-banner";

describe("LegacyDomainBanner", () => {
  it("links to the new site and reopens the backup flow", async () => {
    const user = userEvent.setup();
    const onBackUp = vi.fn();
    render(<LegacyDomainBanner onBackUp={onBackUp} />);

    expect(screen.getByRole("link", { name: "inkpad.moretta.dev" })).toHaveAttribute("href", NEW_INKPAD_URL);

    await user.click(screen.getByRole("button", { name: /back up your projects/i }));
    expect(onBackUp).toHaveBeenCalledTimes(1);
  });
});
