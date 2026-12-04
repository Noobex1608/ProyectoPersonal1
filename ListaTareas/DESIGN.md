---
name: Apunta
description: Gestor de tareas para estudiantes con herramientas de estudio asistidas por IA.
colors:
  tomato: "#F06543"
  tomato-deep: "#d94e2e"
  tomato-strong: "#c2421f"
  tomato-ink: "#a83a1c"
  tomato-wash: "#fdece8"
  tomato-tint: "#f9bfae"
  sandy: "#F09D51"
  sandy-tint: "#fad6b4"
  onyx: "#313638"
  ink: "#1a1c1d"
  slate-strong: "#374151"
  slate: "#6b7280"
  slate-soft: "#9ca3af"
  paper: "#ffffff"
  mist: "#f9fafb"
  cloud-line: "#e5e7eb"
  surface-muted: "#f3f4f6"
  field-line: "#d1d5db"
  alabaster: "#E0DFD5"
  success: "#10b981"
  success-strong: "#047857"
  success-ink: "#065f46"
  success-wash: "#f0fdf4"
  success-tint: "#a7f3d0"
  amber: "#f59e0b"
  amber-ink: "#92400e"
  amber-wash: "#fef3c7"
  amber-tint: "#fde68a"
  error: "#ef4444"
  error-deep: "#dc2626"
  error-ink: "#991b1b"
  error-wash: "#fee2e2"
  error-tint: "#fecaca"
typography:
  score:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif"
    fontSize: "3rem"
    fontWeight: 700
    lineHeight: 1
  display:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.2
  stat:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.1
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.2
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
  lead:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.4
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  pill: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.tomato-strong}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.75rem 1.5rem"
  button-primary-hover:
    backgroundColor: "{colors.tomato-ink}"
    textColor: "{colors.paper}"
  button-danger:
    backgroundColor: "{colors.error}"
    textColor: "{colors.paper}"
    rounded: "{rounded.md}"
    padding: "0.625rem 1rem"
  button-danger-hover:
    backgroundColor: "{colors.error-deep}"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0.75rem"
  nav-link:
    textColor: "{colors.slate}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0.625rem 0.875rem"
  nav-link-active:
    backgroundColor: "{colors.tomato-wash}"
    textColor: "{colors.tomato-ink}"
  card-task:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.md}"
    padding: "1rem"
  panel:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.lg}"
    padding: "1.5rem"
  chip-due:
    backgroundColor: "{colors.cloud-line}"
    textColor: "{colors.slate-strong}"
    rounded: "{rounded.pill}"
    padding: "0.25rem 0.75rem"
  chip-due-soon:
    backgroundColor: "{colors.amber-wash}"
    textColor: "{colors.amber}"
  chip-overdue:
    backgroundColor: "{colors.error-wash}"
    textColor: "{colors.error-deep}"
---

# Design System: Apunta

## Overview

**Creative North Star: "El compañero de estudio"**

Apunta should feel like a friend who sits next to you and helps you prepare: warm, encouraging and never in the way. The interface is a quiet, light workspace (near-white surfaces on a soft mist background) where one warm voice, tomato orange, points at what matters: the next action, the active section, the thing you need to do now. Study tools speak with the same voice as the task list, so asking the AI for help feels like part of planning your week, not a jump into a separate product.

Density is moderate: generous padding inside soft cards, a single readable column on phones, and grids of cards on wider screens. Components are friendly and rounded, rest on a barely-there shadow and lift slightly when you point at them. Warmth comes from the palette and from small touches (a greeting, a sandy accent on icons), not from decoration.

The brand palette declared in `src/style.css` is the authority, including its legible tomato variants for text and filled buttons.

**Key Characteristics:**
- Light, calm surfaces; one warm accent (tomato) carries action and selection.
- Sandy orange as a secondary warmth for icons, gradients and highlights.
- Soft rounded shapes (6–12px) and pill-shaped chips.
- Flat at rest, gentle lift on hover.
- Status is always color plus text: due soon, overdue and priority are never color alone.

## Colors

A warm tomato-and-sand accent pair over cool, quiet neutrals.

### Primary
- **Tomato** (`tomato`): the single voice of action. The brand icon, borders, focus rings and the start of the brand gradient. Too light for text: never put white or small text on it.
- **Strong Tomato** (`tomato-strong`): filled buttons and selected chips that carry white text (5.1:1).
- **Tomato Ink** (`tomato-ink`): tomato text on white or on the wash (links, active navigation, tags), and the hover state of strong tomato (6.4:1).
- **Deep Tomato** (`tomato-deep`): decorative borders and secondary accents; not for text.
- **Tomato Wash** (`tomato-wash`): very light tint behind active navigation items and selected filters.

### Secondary
- **Sandy Orange** (`sandy`): secondary warmth. Greeting and decorative icons, the end stop of the brand gradient (tomato → sandy, 135°) used on the auth screens and on AI/study highlights.

### Neutral
- **Ink** (`ink`): primary text and headings.
- **Onyx** (`onyx`): dark brand neutral for strong surfaces or text on light warm backgrounds.
- **Slate Strong** (`slate-strong`): form labels and secondary headings.
- **Slate** (`slate`): supporting text, descriptions, inactive navigation.
- **Slate Soft** (`slate-soft`): completed task titles, placeholders, scrollbar thumb.
- **Paper** (`paper`): cards, panels, modals, the navigation bar.
- **Mist** (`mist`): the page background behind cards.
- **Cloud Line** (`cloud-line`): dividers, card borders, neutral chips.
- **Field Line** (`field-line`): input borders at rest.
- **Alabaster** (`alabaster`): warm neutral from the brand palette for subtle warm fills.

### Status
- **Success** (`success`): completed states, low priority.
- **Amber** (`amber`) on **Amber Wash** (`amber-wash`): due soon, medium priority.
- **Error** (`error`) / **Deep Error** (`error-deep`) on **Error Wash** (`error-wash`): overdue, high and urgent priority, error messages, sign out.

### Named Rules
**The Tomato Manda Rule.** Tomato is the only interaction color. Active, selected and focused states use tomato (or its wash), never blue. If you reach for `#3b82f6`, use tomato instead.

**The One Gradient Rule.** The only gradient is tomato → sandy at 135°. AI and study features use it too; purple, cyan and pink gradients are not part of the system. Text on the gradient is Ink, never white.

**The Status Pair Rule.** A status color always appears as text on its own wash (amber on amber wash, deep error on error wash) together with a word or icon, so it never relies on color alone.

## Typography

**Body Font:** System UI stack (-apple-system, Segoe UI, Roboto and friends, falling back to sans-serif).
**Mono Font:** ui-monospace stack, only for codes and literal values (Telegram link codes, color hex values).

**Character:** One familiar, native-feeling sans family for everything. Hierarchy comes from size and weight (500–600), never from a second typeface.

### Hierarchy
- **Display** (600, 2.25rem, 1.2): page titles such as the dashboard greeting. Drops to 2rem under 768px.
- **Headline** (600, 1.5rem, 1.2): section headings inside a page and modal titles.
- **Title** (600, 1.25rem, 1.3): card and panel titles.
- **Body** (400, 1rem, 1.5): task descriptions, explanations and AI answers. Keep long AI text around 65–75ch.
- **Label** (500, 0.875rem, 1.4): form labels, buttons, chips, navigation and metadata. The most used size in the app.
- **Caption** (500, 0.75rem, 1.4): badges, counters and fine print.
- **Lead** (600, 1.125rem, 1.4): emphasized intros and subsection titles inside panels.
- **Stat** (700, 2rem, 1.1): numbers on dashboard and summary cards.
- **Score** (700, 3rem, 1): the exam score and large emoji icons (category and task icons).

On screens under 768px the root size drops from 16px to 14px, so every rem value scales down together.

### Named Rules
**The One Family Rule.** No decorative or serif fonts in the interface. Monospace only for code or literal values.

## Layout

Pages sit on the **Mist** background with content in a centered container padded at 2rem (`spacing.xl`). Content is grouped into **Paper** panels and cards rather than free-floating text. Spacing follows a 0.25rem-based scale (`xs` 0.25rem → `xl` 2rem); 1rem and 1.5rem are the everyday gaps between and inside cards.

Responsive breakpoints are 1024px (multi-column grids reduce), 768px (navigation collapses into a toggle menu, type scales down) and 640px (single column, full-width controls). Task lists are always a single vertical column of cards; dashboards and study tools use card grids that collapse to one column on phones.

## Elevation & Depth

A hybrid: surfaces are separated mainly by color (Paper on Mist) with a very soft ambient shadow at rest. Shadows grow only in response to interaction (hover lift) or for layers above the page (modals, auth card). Exact shadow and motion values live in `.impeccable/design.json`.

### Named Rules
**The Lift On Intent Rule.** Cards are flat-ish at rest (`0 1px 3px` at 10% black) and lift 2px with a slightly stronger shadow only on hover. Nothing floats without a reason.

## Shapes

Soft, friendly geometry. Inputs and primary buttons use gently curved corners (6px), task cards and segmented controls slightly more (8px), panels, modals and the auth card 12px, and large study cards 16px. Chips, badges and tags are full pills. Avatars and icon buttons can be circles. Containers never carry a colored bar on one side; tinted containers use a full 1px border in their tint instead.

## Components

### Buttons
Friendly and confident, one clear action per area.
- **Shape:** gently curved (6px; 8px for compact header buttons).
- **Primary:** strong tomato fill, white label text (500 weight), 0.75rem vertical padding; full width inside auth and form cards.
- **Hover / Focus:** background shifts to tomato ink over 200ms; focus shows a tomato outline.
- **Gradient (AI actions):** tomato → sandy fill with Ink text.
- **Disabled:** 60% opacity with a not-allowed cursor.
- **Danger:** error red fill (sign out, destructive confirmations), deepening to deep error on hover.
- **Ghost / Icon:** no background, slate icon that turns ink on hover (modal close, menu toggle).

### Chips
- **Style:** pill shape, label size, 0.25rem × 0.75rem padding.
- **Variants:** neutral due date (slate strong on cloud line), due soon (amber on amber wash), overdue (deep error on error wash), category (white text on the category's own color), tags (tomato ink on tomato wash).

### Cards / Containers
- **Task card:** Paper, 8px corners, 1rem padding, soft rest shadow and hover lift. Priority is shown by the priority chip in its status colors (success ink on success wash, amber ink on amber wash, error ink on error wash); urgent tasks also get a full 1px error-tint border. Completed tasks dim their title to slate soft.
- **Panel:** Paper, 12px corners, 1.5rem padding, soft rest shadow; header separated by a cloud-line divider.
- **Modal:** Paper, 12px corners, large soft shadow, over a 50% black scrim; max height 90vh with internal scroll.

### Inputs / Fields
- **Style:** Paper fill, 1px field-line border, 6px corners, 0.75rem padding, slate strong label above.
- **Focus:** border turns tomato with a 3px tomato ring at 10% opacity.
- **Error / Disabled:** error text on error wash below the field; disabled fields fill with a light gray.

### Navigation
- **Style:** white top bar with a soft shadow; brand icon in tomato beside the "Apunta" wordmark (600 weight).
- **Links:** label-size text with icon, slate at rest, 8px rounded hit area.
- **Hover / Active:** tomato ink text on tomato wash.
- **Mobile:** under 768px the links collapse behind a menu toggle into a vertical list.

### Segmented Filter
A pill-ish track (light gray fill, 8px corners, 0.25rem inset) holding text buttons; the active option becomes a Paper chip with a soft shadow and tomato text.

## Do's and Don'ts

### Do:
- **Do** use the CSS variables from `src/style.css` (`--color-primary-*`, `--color-sandy`, the gray scale, `--color-line`, the `--color-success-*`, `--color-amber-*` and `--color-error-*` families, `--spacing-*`) instead of hardcoded hex values.
- **Do** keep tomato for the one most important action or state on each surface.
- **Do** pair every status color with text or an icon, and use its wash as the background.
- **Do** keep cards on Paper over the Mist background, with 8–12px corners and the soft rest shadow.
- **Do** use the tomato → sandy gradient (135°) for AI and study highlights, with Ink text.
- **Do** use strong tomato for fills with white text and tomato ink for tomato-colored text; plain tomato fails text contrast.

### Don't:
- **Don't** use blue (`#3b82f6`, `#eff6ff`) for active, selected or focus states.
- **Don't** introduce purple, cyan or pink gradients (`#667eea`, `#764ba2`, `#06b6d4`, `#fa709a`).
- **Don't** add a second typeface to the interface.
- **Don't** make cards float at rest with large shadows; large shadows are for modals only.
- **Don't** communicate priority or due status with color alone.
- **Don't** put a colored bar on one side of a rounded container; use a full border, a tint or a labeled chip.
- **Don't** use text glyphs or emoji as interface icons; use the Heroicons set already in the app (user-chosen category emoji are content, not icons).

### Email exception
Account emails (`supabase/templates/`) use Arial and pixel sizes, because email clients do not load system font stacks or rem units reliably. They keep the palette.
