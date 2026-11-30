// InkPad moved from inkpad.shadowbox.games to inkpad.moretta.dev. The old
// deployment stays live for a while and nudges people to back up and move.
// Kept dependency-free so the always-on banner doesn't pull in the dialog's
// ZIP export code.

export const NEW_INKPAD_URL = "https://inkpad.moretta.dev/";
export const NEW_INKPAD_HOST = "inkpad.moretta.dev";
/**
 * Last day the old shadowbox.games deployment stays up (local calendar date).
 * The dialog counts down to it; change it here if the plan moves.
 */
export const LEGACY_SITE_SHUTDOWN_DATE = { year: 2027, month: 2, day: 28 } as const;

export const MIGRATION_NOTICE_STORAGE_KEY = "inkpad:migration-notice";
export const MIGRATION_NOTICE_SNOOZE_MS = 24 * 60 * 60 * 1000;

export function isLegacyShadowboxHost(hostname?: string): boolean {
  const host = (
    hostname
    ?? (typeof window !== "undefined" ? window.location.hostname : "")
  ).toLowerCase();

  return host === "shadowbox.games" || host.endsWith(".shadowbox.games");
}

/**
 * How the migration dialog should auto-open on this browser.
 * - `snoozedUntil`: closed without opting out; reappears after this time.
 * - `suppressed`: never auto-open again ("Don't show again", or a successful
 *   backup export). The banner still links back to the dialog.
 */
interface MigrationNoticeState {
  snoozedUntil?: number;
  suppressed?: "dismissed" | "exported";
}

function readState(): MigrationNoticeState {
  try {
    const raw = localStorage.getItem(MIGRATION_NOTICE_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as MigrationNoticeState) : {};
  } catch {
    return {};
  }
}

function writeState(state: MigrationNoticeState): void {
  try {
    localStorage.setItem(MIGRATION_NOTICE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable: the dialog simply shows again on the next load.
  }
}

export function shouldAutoShowMigrationNotice(now: number = Date.now()): boolean {
  const state = readState();
  if (state.suppressed) return false;
  return typeof state.snoozedUntil !== "number" || now >= state.snoozedUntil;
}

/** Closing the dialog hides it for a day. Never undoes a suppression. */
export function snoozeMigrationNotice(now: number = Date.now()): void {
  const state = readState();
  if (state.suppressed) return;
  writeState({ snoozedUntil: now + MIGRATION_NOTICE_SNOOZE_MS });
}

export function suppressMigrationNotice(reason: "dismissed" | "exported"): void {
  writeState({ suppressed: reason });
}

export interface LegacySiteCountdown {
  /** e.g. "February 28, 2027" */
  dateLabel: string;
  /** Whole calendar days until the shutdown date; 0 on the day, negative after. */
  daysLeft: number;
}

export function getLegacySiteCountdown(now: Date = new Date()): LegacySiteCountdown {
  const { year, month, day } = LEGACY_SITE_SHUTDOWN_DATE;
  // Compare calendar dates in UTC so DST shifts never skew the day count.
  const shutdownDay = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return {
    dateLabel: new Intl.DateTimeFormat("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    }).format(new Date(year, month - 1, day)),
    daysLeft: Math.round((shutdownDay - today) / 86_400_000),
  };
}
