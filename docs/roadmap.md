# InkPad Roadmap and TODO

This is the working implementation checklist. It favors small, testable slices and keeps InkPad local-first, static, and usable without an account.

## Current priorities: Clankerview playthrough follow-up (2026-11-30)

Based on Tobias's supplied live-playthrough transcript and review of the current code. The P1 fixes are implemented and verified locally; syntax guidance and quick-fix discoverability remain next. Preserve the fast, account-free writing and playtesting flow.

### P1: Saving confidence and accurate feedback

- [x] **Make browser saving visible.** Show “Saving…” with a subtle repeating ellipsis while autosave is pending or writing, a brief saved confirmation after persistence, then a compact checkmark. Keep the ellipsis static for reduced-motion preferences. Keep failure and disabled labels visible. Clicking the status opens the browser-storage explanation (follow-up design direction, 2026-11-30). Explain that stories stay in this browser/profile, clearing site data can remove them, and exporting creates a portable backup. Keep the status understandable on narrow screens and to assistive technology.
- [x] **Clarify Save versus download.** Explain that Save writes to browser storage. Replace Save As's “Create a separate local file” description with “Create a separate copy in this browser”; consider “Save a copy…” as the action label. Make clear that Export downloads files.
- [x] **Verify that “saved” means persisted.** Audit fresh samples, imported stories, recovery drafts, and failed writes before displaying “Autosaved.” The autosave hook currently initializes a clean baseline without confirming a write. Coordinate with Phase 6's save-in-flight protection so an older write cannot mark newer edits saved.
- [x] **Confirm export initiation and keep failures actionable.** Show “Download started: story.zip” using the actual filename, plus “Unzip and open index.html to play.” Mention README.html and source.inkpad only when included. Announce feedback accessibly. Do not claim the browser has finished writing the download.
- [x] **Propagate export failure to the dialog.** The export hook currently catches errors without returning a failure result, while the dialog closes after its callback resolves. Keep options and the dialog available on failure, show an actionable error, and allow retry; show success feedback only after ZIP generation and download initiation succeed.
- [x] **Label stale previews visibly.** When errors prevent a new run, show “Showing the last successful run. Fix errors and run again to preview your changes.” directly above the retained preview, with a Problems link. The current explanation is in a tooltip; verify both transcript and scene modes and compact layouts.
- [x] **Verify the exported artifact end to end.** Generate a playable ZIP, extract it, and play through index.html offline, including choices and restart. Check optional README/source contents. The reviewer could not inspect the ZIP; this is a verification gap, not evidence of a broken export.

Verified with the unit suite and `node scripts/verify-playable-export.mjs`: initial persistence, save races and retry, export failure/retry, optional ZIP contents, offline choices/restart, and a retained-preview warning after errors. Save-status layout received layout, typography, and polish passes. The status opens a Save & backup panel with working project-backup and project-management actions; title visibility while typing and panel sizing/contrast were verified in dark, light, and high-contrast themes.

### P2: Error recovery and startup clarity

- [x] **Explain choices placed inline with prose.** Problems and editor diagnostics show “Choices must start on their own line” with a split-line example. The original compiler message and location are preserved. The example line reproduces inkjs’s missing-target error, and variants cover the empty-divert and unexpected-text errors.
- [x] **Expose existing missing-target fixes through Problems.** Problems shows the first applicable divert fix and offers `-> DONE` for loose ends where the insertion is safe. Fixes are undoable in the affected file. Brace and missing `INCLUDE` errors show source-aware guidance alongside the original inkjs message.
- [ ] **Polish and typeset Problems hints with Impeccable.** Use `typeset` and `polish` to clarify the hierarchy between the inkjs message, the hint, any code example, and the quick-fix button. Check spacing and wrapping in the desktop panel and phone drawer. Keep the compiler wording and actions intact.
- [ ] **Investigate misleading startup empty states.** Reproduce in a fresh browser/profile with slow loading. Distinguish editor loading and pending story analysis from genuine “No knots yet” / “No variables declared” states; preserve intentional blank-project states. The transcript both describes an initial sample and reports an empty first screen, so the underlying cause remains unconfirmed.

### P3: Snippet help and offline appearance

- [ ] **Make snippet explanations easier to find.** Show a short description and code example for the selected item, usable with keyboard and pointer navigation. Reuse existing snippet descriptions where possible; the current palette already has description text in its selection footer.
- [ ] **Clarify offline font behavior.** Explain that the story and Ink runtime are embedded and playback works offline with system-font fallbacks. External fonts affect typography, not core playback. Decide whether preserving the selected typography offline warrants bundling fonts; treat this as an optional enhancement after the trust fixes.

## Completed foundation

- [x] Split editor orchestration into focused hooks and workspace components
- [x] Add automated tests for story runtime, preview, autosave, file operations, and leader coordination
- [x] Add local recovery drafts and bounded local snapshots
- [x] Protect live compilation from stale worker responses
- [x] Add a top-level error boundary with recovery-draft export
- [x] Remove duplicate source buffering and unused autosave throttle code
- [x] Centralize content hashing and remove obsolete compiler/sample code
- [x] Define a versioned `InkProject` model
- [x] Change the compiler contract to `{ entryFile, files }`
- [x] Verify virtual-file `INCLUDE` compilation with automated tests
- [x] **Decouple story title, project name, and file names** (2026-07-03)
  - [x] Schema v2 with naming-pin fields (`nameIsExplicit`, `fileNameIsExplicit`, `exportNameIsExplicit`)
  - [x] Forward-only propagation: tag → project name → {entry file, export name}
  - [x] Legacy schema-v1 migration with explicit defaults (never retroactively rename old saves)
  - [x] Unified save path onto `InkProject` (single-file and multi-file use the same model)
  - [x] Storage-key rename-awareness (old keys deleted, no ghost entries in Local Saves)
  - [x] INCLUDE reference rewriting on multi-file rename
  - [x] Desktop file-rail inline rename with pencil icon
  - [x] Settings "File name" caption distinguishing single vs. multi-file behavior
  - [x] Autosave leadership-change recovery (prevent stalling on filename change)
  - [x] 25 unit tests covering schema, migration, reconciliation, pinning, INCLUDE rewriting
  - [x] End-to-end browser verification: tag→name→file auto-follow, pinning, multi-file transition, legacy load
  - See: [`docs/archive/naming-refactor-completed.md`](./archive/naming-refactor-completed.md)

## Phase 1: Preferences and settings

- [x] Define a versioned `UserPreferences` type separate from `InkProject`
- [x] Add a typed preferences storage module; avoid scattered `localStorage` calls
- [x] Add a settings menu
- [x] Add preview mode: `transcript` or `scene`
- [x] Add editor word-wrap preference
- [x] Add editor and preview font-size preferences
- [x] Expose supported color themes through settings
- [x] Add a high-contrast application theme
- [x] Decide which settings are global user preferences versus project-specific behavior
- [x] Store author and preview mode with each local story
- [x] Add story typeface preference and synchronize with HTML export
- [x] Add privacy controls and coarse analytics opt-out
- [x] Add About links and preference reset behavior
- [x] Add preference migration/default tests
- [x] Verify keyboard navigation, focus behavior, and responsive settings layout
- [ ] **Improve text contrast in the editor workspace.** The December 2, 2026 desktop PageSpeed report flagged Run labels, CodeMirror keywords, strings, and numbers, and string, number, and boolean values in Variables. Check the rendered colors in each theme, including active-line and button interaction states, against WCAG AA (4.5:1 for normal text).
- [ ] Complete manual screen-reader verification

## Phase 2: Preview modes

- [x] Preserve the current transcript behavior as one renderer
- [x] Add a current-passage scene renderer
- [x] Keep runtime/story state independent from either presentation mode
- [x] Store the preferred preview mode with each local story
- [x] Move Back and restart into a consistent Story Preview header
- [x] Explain both modes in Settings
- [x] Test choices, tags, completion, restart, and stale-preview states in both modes

## Phase 3: Completions and snippets

> Authoritative design: [`structural-assistance-spec.md`](./structural-assistance-spec.md) (symbol table, completion, diagnostics, quick fixes, go-to-definition, Ink Info, and snippets).
>
> Status note: the desktop structural-assistance core and Insert palette are shipped. Remaining work is mainly mobile parity and broader fixture-backed diagnostics.

- [x] Define the shared tolerant symbol-table result used by completions and quick fixes
- [x] Index knots, stitches, and function knots with source locations
- [x] Extend the index to variables, constants, lists, list items, and external functions
- [x] Make the index readable by the CodeMirror editor without coupling it to React render state
- [x] Install `@codemirror/autocomplete` and register Ink completion sources
- [x] Add divert completion for known knots and stitches
- [x] Add explicit desktop snippet completion backed by the shared snippet library
- [x] Add variable/list completion in relevant contexts
- [x] Keep the shared snippet library and mobile insertion surfaces in place
- [x] Add desktop access to static built-in snippets through explicit completion
- [x] Store custom snippets separately in browser storage under `inkpad:custom-snippets`
- [x] Add a searchable Insert palette for syntax, built-in examples, library snippets, and custom snippets
- [x] Add create, edit, and delete controls for custom snippets
- [x] Add completion tests for incomplete and invalid Ink source
- [x] Add choice/gather Enter continuation
- [x] Add Ink-aware auto-close/type-over for knot declarations and block comments
- [x] Add symbol resolution for divert targets and declarations
- [x] Add desktop go-to-definition for active-file diverts and declarations
- [x] Add Ink Info hover with concise target/declaration identity and Go to definition
- [ ] Add mobile target picker for known knots and stitches
- [ ] Add mobile quick-fix sheet / Problems-panel fix buttons
- [ ] Add fixture-backed diagnostic expansion, starting with empty-choice if the inkjs diagnostic is stable
- [x] Add cross-file go-to-definition after file-switching behavior is explicit

## Phase 4: Shareable project snapshots

- [ ] Define canonical `InkProject` serialization
- [ ] Add schema-version validation and migration boundaries
- [ ] Compress and URL-safe encode immutable project snapshots
- [ ] Establish a practical maximum URL size and show actionable errors
- [ ] Ensure opening a snapshot creates a new local project instead of overwriting existing work
- [ ] Add share/copy-link UI
- [ ] Add malformed, unsupported-version, and oversized snapshot tests
- [ ] Document privacy: links contain the shared project data and should be treated accordingly
- [ ] Keep a future anonymous blob/short-link service optional and compatible with the same snapshot payload

## Phase 5: Multi-file projects

- [x] Promote live editor compile state from `InkDocument` to `InkProject`
- [x] Add a project file list and active-file selection
- [x] Add create, rename, duplicate, and delete file operations
- [x] Prevent deletion or invalid renaming of the entry file without an explicit replacement
- [x] Add minimal create-file support
- [x] Resolve exact-name `INCLUDE` paths from the project file map
- [x] Define and document project-relative path behavior; normalized paths such as `chapters/one.ink` resolve from the project file map by exact path
- [x] Display compiler errors with filename and line information
- [x] Route Problems clicks by file before jumping to the diagnostic line
- [ ] Finish project persistence hardening beyond serialized `.inkpad` autosave
- [x] Add `.inkpad` export
- [x] Add `.inkpad` import with manifest and path validation
- [x] Keep plain `.ink` import/export working as a single-file project workflow
- [x] Migrate existing local single-file saves safely
- [ ] Add multi-file recovery and snapshot tests
- [x] Make desktop project drawer collapsible and collapsed by default when only a single Ink file is open
- [x] Update New controls to offer adding an Ink file or starting a blank project
- [ ] Mobile/tablet project drawer UX pass and real-device checks:
  - [ ] Decide whether phones should hide the file strip behind the top menu, a compact icon, or a drawer
  - [ ] Verify add-file, switch-file, and blank-project flows on phone and tablet viewports
  - [ ] Re-check keyboard survival, horizontal overflow, and accessible labels after the project drawer changes

## Phase 6: Persistence hardening

- [ ] Consolidate lifecycle flush handling without removing crash recovery
- [ ] Define project-level autosave and snapshot keys
- [x] Add save-in-flight protection so older writes cannot mark newer content saved
- [x] Add tests for editing during an active save
- [ ] Add tests for file/project switching with pending recovery writes
- [ ] Decide the multi-tab policy explicitly:
  - [ ] enforce actual read-only behavior for non-leader tabs, or
  - [ ] replace leader election with version/conflict detection
- [ ] Prevent non-leader tabs from overwriting shared recovery data
- [ ] Revisit storage limits once snapshots contain multiple files

## Phase 7: Worker lifecycle and performance

- [x] Measure compiler worker startup and compile cost with a representative large story
- [x] Add a lazy, shared compiler worker with request routing
- [x] Reject pending requests after a worker crash and recreate the worker on the next compile
- [x] Dispose of the shared worker during hot-module replacement
- [x] Discard stale results and keep at most one newer live compile waiting while the worker is busy
- [ ] Benchmark live compilation for larger multi-file projects

## Ongoing quality work

- [ ] Accessibility audit against WCAG 2.1 AA
- [ ] Keyboard shortcuts reference
- [ ] Clear onboarding and Ink help links
- [ ] Error/warning filtering for larger projects
- [ ] Current knot/stitch breadcrumb
- [ ] Outline panel for knots, stitches, and functions
- [ ] Export safety messaging when compilation fails
- [x] Mobile authoring improvements

## Explicit non-goals for the current roadmap

- User accounts or authentication
- Live collaborative editing
- Required backend services
- Cloud persistence as the primary save model

These may be reconsidered later, but current sharing is intentionally based on portable, immutable project snapshots.
