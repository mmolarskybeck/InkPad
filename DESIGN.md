---
name: InkPad
description: A sleek web-based IDE for Ink story development. Precise, responsive, tactile feedback without distraction.
colors:
  editor-bg: "#1b1c27"
  panel-bg: "#1e2233"
  border-color: "#292e42"
  accent-blue: "#7692f9"
  secondary-blue: "#80d4ff"
  text-primary: "#a6b0d8"
  text-emphasis: "#cbd5f6"
  text-secondary: "#868fb6"
  success: "#5ed9a6"
  error: "#f7788f"
  warning: "#ffbf66"
  syntax-keyword: "#d49bf8"
  syntax-string: "#9ece6a"
  syntax-number: "#ffab66"
typography:
  display:
    fontFamily: "var(--font-sans, Inter), sans-serif"
    fontSize: "clamp(2rem, 5vw, 3.5rem)"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "var(--font-sans, Inter), sans-serif"
    fontSize: "clamp(1.5rem, 3vw, 2rem)"
    fontWeight: 600
    lineHeight: 1.2
  title:
    fontFamily: "var(--font-sans, Inter), sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "var(--font-sans, Inter), sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  label:
    fontFamily: "var(--font-sans, Inter), sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.05em"
  code:
    fontFamily: "'JetBrains Mono', monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
    fontVariantLigatures: "none"
rounded:
  lg: "8px"
  md: "6px"
  sm: "4px"
  xs: "2px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent-blue}"
    textColor: "var(--primary-foreground)"
    rounded: "{rounded.md}"
    padding: "8px 16px (h-10)"
  button-secondary:
    backgroundColor: "var(--secondary)"
    textColor: "var(--secondary-foreground)"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
  button-destructive:
    backgroundColor: "var(--destructive)"
    textColor: "var(--destructive-foreground)"
  input-default:
    backgroundColor: "{colors.editor-bg}"
    borderColor: "{colors.border-color}"
    textColor: "{colors.text-emphasis}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
  card-default:
    backgroundColor: "{colors.panel-bg}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: InkPad

<!-- impeccable:design-map -->
Name: InkPad
Colors: editor-bg #1b1c27, panel-bg #1e2233, border-color #292e42, accent-blue #7692f9, secondary-blue #80d4ff, text-primary #a6b0d8, text-emphasis #cbd5f6, text-secondary #868fb6, success #5ed9a6, error #f7788f, warning #ffbf66 (+3 more in the frontmatter)
Fonts: var(--font-sans (display, headline, title, body, label); JetBrains Mono (code)
Spacing: xs 4px, sm 8px, md 16px, lg 24px, xl 32px
Radius: lg 8px, md 6px, sm 4px, xs 2px
North Star: "The Clean Desk"
Rules:
- The One Blue Rule. Accent Blue is used sparingly — never more than ~10% of any screen.
- The Green Is Action Rule. Success green is reserved for forward movement and confirmation (compile success, list values, positive state).
- The Clarity Rule. Every text element serves a function; size and weight are never decorative.
- The Monospace Rule. Monospace is for the editor and technical/code labels only.
- (+2 more)
Don't:
- Don't use gradient text or gradient backgrounds as a design accent; use solid theme tokens.
- Don't add shadows without a reason (hover, elevation, overlay).
- Don't hardcode hex colors in components — always reference the CSS custom properties so theming (including sepia and high-contrast) keeps working.
- Don't pair additional font families into the UI beyond Inter (sans) and JetBrains Mono (code); the dev-only [font-switcher.tsx](client/src/components/font-switcher.tsx) is an experimentation tool, not a shipped option.
- Don't create cluttered layouts with competing affordances.
- Don't use secondary-blue for primary CTAs; reserve accent-blue for the main action.
- Don't animate layout properties (width, height, left/right) unless absolutely necessary; animate transform, opacity, and color instead.
- Don't gate content visibility on a CSS animation; ensure content is always visible by default, with animation as enhancement.
- Don't assume dark mode elsewhere in the app just because it's the default — light, high-contrast, and system-follow-OS must all keep working.
- Don't exceed 70ch line length for body text; readability suffers above that.
Map: client/index.html
Map: client/src/index.css
Map: client/src/editor/codemirror/ink-highlight-style.ts
Map: tailwind.config.ts
Map: client/src/components/font-switcher.tsx
Full: .impeccable/design-full.md (read a section when you need its detail)
