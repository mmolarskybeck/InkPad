import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getLegacySiteCountdown,
  MIGRATION_NOTICE_SNOOZE_MS,
  shouldAutoShowMigrationNotice,
  snoozeMigrationNotice,
  suppressMigrationNotice,
} from "./domain-migration";

describe("migration notice frequency", () => {
  // Node's built-in localStorage is unreliable under the test runner; use an
  // in-memory Storage so these tests never touch real state.
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
      clear: () => store.clear(),
      key: (index: number) => [...store.keys()][index] ?? null,
      get length() { return store.size; },
    } satisfies Storage);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows by default", () => {
    expect(shouldAutoShowMigrationNotice()).toBe(true);
  });

  it("snoozes for 24 hours after closing", () => {
    const now = 1_000_000;
    snoozeMigrationNotice(now);
    expect(shouldAutoShowMigrationNotice(now + 1000)).toBe(false);
    expect(shouldAutoShowMigrationNotice(now + MIGRATION_NOTICE_SNOOZE_MS)).toBe(true);
  });

  it("stays hidden after don't-show-again or an export, even when closed later", () => {
    suppressMigrationNotice("exported");
    snoozeMigrationNotice(0);
    expect(shouldAutoShowMigrationNotice(Number.MAX_SAFE_INTEGER)).toBe(false);

    localStorage.clear();
    suppressMigrationNotice("dismissed");
    expect(shouldAutoShowMigrationNotice()).toBe(false);
  });

  it("ignores corrupt stored state", () => {
    localStorage.setItem("inkpad:migration-notice", "{nope");
    expect(shouldAutoShowMigrationNotice()).toBe(true);
  });
});

describe("getLegacySiteCountdown", () => {
  it("counts whole calendar days to February 28, 2027", () => {
    expect(getLegacySiteCountdown(new Date(2026, 10, 30, 23, 59))).toEqual({
      dateLabel: "February 28, 2027",
      daysLeft: 90,
    });
    expect(getLegacySiteCountdown(new Date(2027, 1, 27, 0, 1)).daysLeft).toBe(1);
    expect(getLegacySiteCountdown(new Date(2027, 1, 28, 12)).daysLeft).toBe(0);
    expect(getLegacySiteCountdown(new Date(2027, 2, 2)).daysLeft).toBe(-2);
  });
});
