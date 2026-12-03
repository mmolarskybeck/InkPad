# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Interactive fiction writers, game developers, and storytellers working with Inkle Studios' Ink language. They range from hobbyists exploring narrative design to professional game writers managing complex branching narratives. They work on personal devices, in browsers, and value frictionless access—no installation, no auth barriers, no bloat.

## Product Purpose

InkPad is a complete, browser-based editor for Ink story development. It eliminates friction: write in the browser, compile instantly, test interactively, inspect variables, debug in real-time—all client-side, no backend required. The goal is to make Ink development feel native, fast, and elegant so writers focus on story, not tooling.

## Positioning

InkPad is the ink editor you can open in a browser tab and use straight away, with ink-aware help that the official desktop editor (Inky) doesn't have. Claims it can truthfully make that Inky can't:

- **No install, any device.** It runs in a browser tab, including Chromebooks, locked-down school or work machines, tablets and phones.
- **Ink-aware assistance.** Completions for diverts, variables, lists and functions; go-to-definition across files; quick fixes for common structural mistakes; and a searchable Insert palette of syntax helpers and snippets.
- **The playthrough survives edits.** Live compilation restores the current playthrough where it can, and keeps the last working preview when an edit fails to compile.
- **Ready-to-share playable export.** One export produces a playable web story ZIP, with an optional author guide and an optional editable source bundle.

InkPad is independent and is not affiliated with or endorsed by Inkle Studios. Anything that presents InkPad publicly must keep that clear and must not imply official status.

## Operating Context

Real situations InkPad is used in or designed for:

- **Learning ink.** Beginners and students trying ink with nothing to install, including in classrooms and workshops.
- **Game jams and prototyping.** Quick branching drafts that later move into Unity or another engine as compiled JSON or portable `.ink` source.
- **Drafting on the go.** Writing or playtesting on a phone or tablet away from the main machine.
- **Long personal projects.** Ongoing multi-file stories written over weeks, saved in the browser and backed up as `.inkpad` exports. This is the area to grow into: the goal is for InkPad to get better at long projects over time until it can handle all of a writer's ink development. It doesn't fully do that yet.

The files writers work with are `.ink` source (portable to other ink tools), `.inkpad` bundles (InkPad-specific, full fidelity), compiled JSON, and playable web exports.

## Capabilities and Constraints

- **Static, client-side only.** There's no backend and no accounts. ink compiles and runs in the browser (inkjs in a Web Worker), and stories are never uploaded to a server. Every new feature has to work as a static deployment.
- **Storage is local to one browser.** Projects live in browser storage (IndexedDB, with the recovery draft in localStorage). Moving between devices or browsers means exporting. Custom snippets stay in the browser and aren't included in exports.
- **Analytics are minimal and can be turned off.** Coarse events only, with sanitized URLs, and they can be disabled completely in Settings.
- **Planned, not built yet:** shareable, unchangeable project snapshot links (opening one must create a new local project, never overwrite one); hardening for multi-tab use and saving; file navigation, quick fixes and accessibility checks on mobile. See `docs/roadmap.md`.
- **Terminology:** the README and in-app copy write "ink" in lowercase for the language, following Inkle's usage. "Project", "story title" (from the `# title:` tag) and "file name" are separate things and are edited separately.
- **License:** MIT. The third-party notices in `THIRD_PARTY_NOTICES.md` must stay accurate.

## Brand Personality

**Sleek, elegant, snappy.**

- **Sleek**: Minimal surface, dark and refined, every interaction feels considered and responsive. Not playful; not corporate. Crafted restraint.
- **Elegant**: Sophisticated, purposeful, respect the craft. Inspired by writing-first tools (Obsidian, Scrivener) where design gets out of the way.
- **Snappy**: Instant feedback, no lag, real-time compilation, immediate visual response. The tool feels alive.

## Anti-references

**Avoid:**
- Cluttered UIs with too many affordances competing for attention.
- Overly "designed" or flashy interfaces (trendy gradients, motion for show, excessive color).
- Clunky, heavy, or sluggish interactions.
- Corporate or corporate-adjacent aesthetics (rigid grids, sanitized charts, "modern sans" everywhere).

**Embrace instead:**
- The restraint and focus of Obsidian's sidebar-driven layout.
- The clarity and hierarchy of VS Code's dual-panel editor.
- Scrivener's respect for the writer's workflow (organization without distraction).

## Design Principles

1. **Respect the writer's focus.** Every UI element must earn its place; distraction is the enemy.
2. **Show, don't tell.** Real-time feedback, visual feedback for every action, no modal dialogs where a panel would do.
3. **Craft over trend.** Timeless, refined design that won't feel dated in 2 years. Embrace dark theme and understated elegance.
4. **Speed is a feature.** Instant compilation, instant visual response, zero perceived latency. Performance is aesthetic.
5. **Semantic clarity.** Errors, warnings, syntax, states—each must be instantly legible without requiring a legend.

## Evidence on Hand

- **What exists:** the live app at https://inkpad.moretta.dev and the landing page at https://moretta.dev/inkpad.
- **No testimonials, usage numbers, user quotes or press yet.** Future work must not invent any of these or suggest they exist.
- **The bundled story is a tutorial written for InkPad** (*The Last Train*, `client/src/data/tutorial-story.ink`). It replaced an earlier sample that wasn't written by the InkPad author. It teaches ink basics through TRY comments, and Help can reopen or reset it.

## Product Principles

1. **Local-first, account-free.** A writer's story stays on their device unless they choose to export it. Never trade that away for convenience.
2. **Zero setup to first playthrough.** Opening a tab and running a story has to stay instant. People learning ink or working at a jam depend on it.
3. **Grow into the long project.** Judge new work by whether it moves InkPad closer to being a writer's only ink tool for multi-week, multi-file stories.
4. **Never lose the writer's work or place.** Recovery drafts, the last working preview, a restored playthrough and an honest save state all come first.
5. **Faithful to ink, independent of Inkle.** Exports stay portable and compatible with the wider ink ecosystem, and nothing implies Inkle endorses InkPad.

## Accessibility & Inclusion

- **WCAG 2.1 AA** as the minimum standard.
- All interactive elements must be keyboard-navigable; focus must be visible and managed intentionally.
- Color alone must never convey information; support reduced motion in all animations and transitions.
- Text contrast must be ≥4.5:1 for body copy, ≥3:1 for large text.
- Error messages and warnings must be explicit and actionable, never relying on color cues alone.
