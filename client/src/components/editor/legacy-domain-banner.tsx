import { NEW_INKPAD_HOST, NEW_INKPAD_URL } from "@/lib/domain-migration";

interface LegacyDomainBannerProps {
  onBackUp: () => void;
}

const linkClass =
  "rounded-sm font-medium text-text-emphasis underline decoration-[color-mix(in_srgb,currentColor_40%,transparent)] underline-offset-[3px] transition-colors hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Persistent strip on the old shadowbox.games deployment, so someone who
 * dismisses the migration dialog in a hurry still sees where InkPad went.
 */
export function LegacyDomainBanner({ onBackUp }: LegacyDomainBannerProps) {
  return (
    <div
      role="region"
      aria-label="InkPad has moved"
      className="shrink-0 border-b border-border-color bg-[color-mix(in_srgb,var(--accent-blue)_10%,var(--panel-bg))] px-4 py-1.5 text-center text-[0.8125rem] leading-snug text-text-primary text-balance"
    >
      InkPad has moved to{" "}
      <a href={NEW_INKPAD_URL} className={linkClass}>
        {NEW_INKPAD_HOST}
      </a>
      . Remember to{" "}
      <button type="button" onClick={onBackUp} className={linkClass}>
        back up your projects
      </button>{" "}
      before you switch.
    </div>
  );
}
