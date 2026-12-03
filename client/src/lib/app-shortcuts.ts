import type { ShortcutKey } from "@/lib/keyboard-shortcuts";

export interface AppShortcut {
  label: string;
  keys: readonly ShortcutKey[];
}

/**
 * The one list of InkPad's keyboard shortcuts. Tooltips, menus, and the Help
 * dialog read from here, so a rebinding only has to change one place (plus
 * the handler that actually listens for it).
 */
export const APP_SHORTCUTS = {
  run: { label: "Run story", keys: ["mod", "enter"] },
  save: { label: "Save project", keys: ["mod", "s"] },
  open: { label: "Open file", keys: ["mod", "o"] },
  // Browsers reserve ⌘N / Ctrl+N for a new window and never deliver it to the page.
  newProject: { label: "New project", keys: ["mod", "alt", "n"] },
  insert: { label: "Insert…", keys: ["mod", "shift", "i"] },
  find: { label: "Find and replace", keys: ["mod", "f"] },
  goToDefinition: { label: "Go to definition", keys: ["F12"] },
  goToDefinitionClick: { label: "Go to definition", keys: ["mod", "Click"] },
  autocomplete: { label: "Show suggestions", keys: ["ctrl", "Space"] },
  undo: { label: "Undo", keys: ["mod", "z"] },
  redo: { label: "Redo", keys: ["mod", "shift", "z"] },
} as const satisfies Record<string, AppShortcut>;

export interface HelpShortcutRow {
  label: string;
  /** One or more chords that do the same thing, shown as "A or B". */
  chords: readonly (readonly ShortcutKey[])[];
}

const row = (shortcut: AppShortcut, ...alternatives: AppShortcut[]): HelpShortcutRow => ({
  label: shortcut.label,
  chords: [shortcut.keys, ...alternatives.map(({ keys }) => keys)],
});

/** Rows shown in the Help dialog, in display order. */
export const HELP_SHORTCUTS: readonly HelpShortcutRow[] = [
  row(APP_SHORTCUTS.run),
  row(APP_SHORTCUTS.save),
  row(APP_SHORTCUTS.open),
  row(APP_SHORTCUTS.newProject),
  row(APP_SHORTCUTS.insert),
  row(APP_SHORTCUTS.find),
  row(APP_SHORTCUTS.autocomplete),
  row(APP_SHORTCUTS.goToDefinition, APP_SHORTCUTS.goToDefinitionClick),
  row(APP_SHORTCUTS.undo),
  row(APP_SHORTCUTS.redo),
];
