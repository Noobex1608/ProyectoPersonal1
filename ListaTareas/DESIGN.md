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
  petroleo: "#4e7d82"
  petroleo-strong: "#4e7d82"
  petroleo-deep: "#3d6569"
  petroleo-ink: "#3d6569"
  petroleo-wash: "#ecf3f3"
  petroleo-tint: "#d3e3e4"
  onyx: "#313638"
  ink: "#1a1c1d"
  slate-strong: "#374151"
  slate: "#6b7280"
  slate-soft: "#9ca3af"
  paper: "#ffffff"
  mist: "#faf8f5"
  cloud-line: "#e9e4dc"
  surface-muted: "#f2efe9"
  field-line: "#d6d1c8"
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
    fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 700
    lineHeight: 1
  display:
    fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.2
  stat:
    fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.1
  headline:
    fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.2
  title:
    fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
  lead:
    fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.4
  caption:
    fontFamily: "'Figtree Variable', 'Figtree Fallback', system-ui, sans-serif"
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
  button-study:
    backgroundColor: "{colors.petroleo-wash}"
    textColor: "{colors.petroleo-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
  button-study-hover:
    backgroundColor: "#dfeced"
  button-signout:
    backgroundColor: "transparent"
    textColor: "{colors.slate}"
    rounded: "{rounded.md}"
    padding: "0.5625rem 0.875rem"
  button-signout-hover:
    backgroundColor: "{colors.error-wash}"
    textColor: "{colors.error-ink}"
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
    backgroundColor: "{colors.petroleo-wash}"
    textColor: "{colors.petroleo-ink}"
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

Apunta should feel like a friend who sits next to you and helps you prepare: warm, encouraging and never in the way. The interface is a quiet, light workspace (white cards on warm paper) with two voices that never compete. Tomato orange is the call to act: the one main action on each screen, the brand mark and the Pomodoro. Petróleo, its complementary blue-green muted to low saturation, is the calm voice of orientation and focus: where you are, what you selected, links, focus rings, and the study and AI tools. Because tomato appears rarely, it is always worth looking at; because petróleo carries everything else, the workspace stays quiet enough to study in.

Density is moderate: generous padding inside soft cards, a single readable column on phones, and grids of cards on wider screens. Components are friendly and rounded, rest on a barely-there shadow and lift slightly when you point at them. Warmth comes from the tomato accents and from small touches (a greeting), not from decoration or gradients.

The brand palette declared in `src/style.css` is the authority, including its legible tomato and petróleo variants for text and filled buttons.

**Key Characteristics:**
- Warm paper surfaces; tomato for the main action, muted petróleo for navigation, selection, focus and study. Split 60-30-10: paper, petróleo, tomato.
- Solid fills only: no decorative gradients.
- Soft rounded shapes (6–12px) and pill-shaped chips.
- Flat at rest, gentle lift on hover.
- Status is always color plus text: due soon, overdue and priority are never color alone.

## Colors

A complementary pair over warm paper neutrals: saturated tomato to act, muted petróleo (about 25% saturation) to orient and study. Complements vibrate when both are saturated, so only tomato is.

### Primary
- **Tomato** (`tomato`): the brand icon and the Pomodoro timer fill. Too light for text: never put white or small text on it.
- **Strong Tomato** (`tomato-strong`): the filled primary button of each surface (Nueva tarea, Apuntar, Estudiar 25 min, Iniciar sesión) and the Pomodoro start button, with white text (5.1:1).
- **Tomato Ink** (`tomato-ink`): hover state of strong tomato (6.4:1).
- **Tomato Wash / Tint** (`tomato-wash`, `tomato-tint`): kept in the tokens for rare tomato highlights; navigation and selection no longer use them.

### Secondary
- **Petróleo** (`petroleo`): tomato's complement, muted. Focus rings, selected borders, chart bars, decorative icons and list markers.
- **Strong Petróleo** (`petroleo-strong`): small fills only, with white text (4.6:1): AI icon tiles, step numbers, progress bars and switches. Study and AI buttons are tonal instead (wash fill, ink text, tint border).
- **Petróleo Ink** (`petroleo-ink`): links, active navigation, selected filters and tabs, tags, text of tonal buttons (6.4:1 on white, 5.7:1 on wash).
- **Petróleo Wash** (`petroleo-wash`): behind active navigation, selected items, soft highlight cards and tonal study/AI buttons (hover `--color-accent-hover`, #dfeced).
- **Petróleo Tint** (`petroleo-tint`): soft borders of selected containers and tonal buttons.
- **Sandy Orange** (`sandy`): retired from the interface; only the calendar load legend still uses its tint.

### Neutral
- **Ink** (`ink`): primary text and headings.
- **Onyx** (`onyx`): dark brand neutral for strong surfaces or text on light warm backgrounds.
- **Slate Strong** (`slate-strong`): form labels and secondary headings.
- **Slate** (`slate`): supporting text, descriptions, inactive navigation.
- **Slate Soft** (`slate-soft`): completed task titles, placeholders, scrollbar thumb.
- **Paper** (`paper`): cards, panels, modals, the navigation bar.
- **Mist** (`mist`): warm paper, the page background behind cards.
- **Cloud Line** (`cloud-line`): warm dividers, card borders, neutral chips.
- **Field Line** (`field-line`): input borders at rest.
- **Alabaster** (`alabaster`): warm neutral from the brand palette for subtle warm fills.

### Status
- **Success** (`success`): completed states, low priority.
- **Amber** (`amber`) on **Amber Wash** (`amber-wash`): due soon, medium priority.
- **Error** (`error`) / **Deep Error** (`error-deep`) on **Error Wash** (`error-wash`): overdue, high and urgent priority, error messages, and the hover of sign out.

### Named Rules
**The Tomato Is Scarce Rule.** Tomato fills at most one main action per surface (plus the brand mark and the Pomodoro, which is literally a tomato). Everything else that needs color uses petróleo or a neutral. If a screen shows two tomato buttons, one of them is secondary.

**The Petróleo Orients Rule.** Active, selected and focused states, links and study/AI tools use muted petróleo, mostly as wash with ink text (tonal), never as large saturated fills and never generic blue (`#3b82f6`).

**The No Gradient Rule.** Fills are solid. The former tomato → sandy gradient is gone, including the auth screens (Mist background) and AI buttons (tonal petróleo). No glows on hover: only the fill darkens.

**The Status Pair Rule.** A status color always appears as text on its own wash (amber on amber wash, deep error on error wash) together with a word or icon, so it never relies on color alone.

## Typography

**Body Font:** Figtree (variable, 300–900), self-hosted through `@fontsource-variable/figtree` (latin and latin-ext, normal only) so it works offline and never calls Google. Fallback: `Figtree Fallback`, Arial adjusted to Figtree metrics (size-adjust 99.5%, ascent 95.5%, descent 25.1%) so text does not jump while the font loads.
**Mono Font:** ui-monospace stack, only for codes and literal values (Telegram link codes, color hex values).

**Character:** A friendly geometric sans: the geometry gives order, the open curves give warmth, and it looks the same on every device (the former system stack changed between Windows, iPhone and Android). One family for everything; hierarchy comes from size and weight (500–700), never from a second typeface. Headings use `text-wrap: balance`, paragraphs `text-wrap: pretty`; h1 and h2 tighten slightly (-0.015em, -0.01em) because Figtree is wide. Figtree figures are proportional by default, so counters, money, dates in lists and timers set `font-variant-numeric: tabular-nums`.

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
**The One Family Rule.** Figtree is the only interface face, including chart and mind map labels. No decorative or serif fonts. Monospace only for code or literal values.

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
- **Hover / Focus:** background shifts to tomato ink over 200ms; focus shows a petróleo outline.
- **Study / AI:** strong petróleo fill with white text, deepening to deep petróleo on hover.
- **Secondary:** Paper fill, field-line border, Ink text; for the supporting action next to a primary one.
- **Disabled:** 60% opacity with a not-allowed cursor.
- **Danger:** error red fill for destructive confirmations, deepening to deep error on hover.
- **Sign out:** quiet outline button (slate text, cloud-line border); turns error ink on error wash only on hover.
- **Ghost / Icon:** no background, slate icon that turns ink on hover (modal close, menu toggle).

### Chips
- **Style:** pill shape, label size, 0.25rem × 0.75rem padding.
- **Variants:** neutral due date (slate strong on cloud line), due soon (amber on amber wash), overdue (deep error on error wash), category (white text on the category's own color), tags (petróleo ink on petróleo wash).

### Cards / Containers
- **Task card:** Paper, 8px corners, 1rem padding, soft rest shadow and hover lift. Priority is shown by the priority chip in its status colors (success ink on success wash, amber ink on amber wash, error ink on error wash); urgent tasks also get a full 1px error-tint border. Completed tasks dim their title to slate soft.
- **Panel:** Paper, 12px corners, 1.5rem padding, soft rest shadow; header separated by a cloud-line divider.
- **Modal:** Paper, 12px corners, large soft shadow, over a 50% black scrim; max height 90vh with internal scroll.

### Inputs / Fields
- **Style:** Paper fill, 1px field-line border, 6px corners, 0.75rem padding, slate strong label above.
- **Focus:** border turns petróleo with a soft petróleo ring.
- **Error / Disabled:** error text on error wash below the field; disabled fields fill with a light gray.

### Brand mark
- **Form:** a white «A» whose crossbar is a check mark (to jot down and to finish in one stroke) on a tomato tile with 16/64 corners. Source: `public/favicon.svg` (viewBox 64, strokes 7 and 6 with round caps and joins); in the UI it is the `BrandMark.vue` component, always beside the "Apunta" wordmark and never recolored.
- **App icons:** `node docs/brand-icons.mjs` regenerates every PNG from the same drawing: `pwa-192x192` and `pwa-512x512` (rounded tile), `maskable-512x512` (full-bleed tomato, letter at 70% inside the safe zone), `apple-touch-icon` (full-bleed square, iOS rounds it) and `badge-96x96` (white silhouette on transparent for Android notifications).

### Navigation
- **Style:** white top bar with a soft shadow; the brand mark (1.75rem) beside the "Apunta" wordmark (600 weight).
- **Links:** label-size text with icon, slate at rest, 8px rounded hit area.
- **Hover:** ink text on surface-muted.
- **Active:** petróleo ink text on petróleo wash.
- **Mobile:** under 768px the links collapse behind a menu toggle into a vertical list.

### Segmented Filter
A pill-ish track (light gray fill, 8px corners, 0.25rem inset) holding text buttons; the active option becomes a Paper chip with a soft shadow and petróleo text.

### Access screens (AuthLayout)
Login, sign-up, password recovery, new password and the two-step code share `src/components/auth/AuthLayout.vue`; each view only supplies its form (styles in `auth-ui.css`).
- **Composition:** desktop splits into the warm paper side (brand top-left, today's weekday in petróleo ink and the date as the **Date display** role, one sentence on what Apunta does, a week strip starting today) and a full-height white panel (border-left line) with the heading, the form and the tomato submit. Under 960px it stacks: brand and a smaller date, the form panel, then the strip.
- **Week strip:** example deliveries only, always labelled «Ejemplo»; 7 days on wide screens, 5 under 1400px, 3 on tablet and phone so titles never break mid-word. Today is the petróleo wash cell; status chips follow the Status Pair Rule.
- **Motion:** the one authored moment: the days settle in one after another (520ms exponential ease-out, 55ms apart) and today lands last; none under reduced motion.
- **Date display** (700, clamp 3.5–5.75rem, 1, -0.035em; 2.25rem on phones): only for today's date on the access screens.

## Do's and Don'ts

### Do:
- **Do** use the CSS variables from `src/style.css` (`--color-primary-*` for tomato, `--color-accent-*` for petróleo, the gray scale, `--color-line`, the `--color-success-*`, `--color-amber-*` and `--color-error-*` families, `--spacing-*`) instead of hardcoded hex values.
- **Do** keep tomato for the one most important action on each surface; use petróleo for navigation, selection, focus and study tools.
- **Do** pair every status color with text or an icon, and use its wash as the background.
- **Do** keep cards on Paper over the Mist background, with 8–12px corners and the soft rest shadow.
- **Do** use strong tomato or strong petróleo for fills with white text, and petróleo ink for colored text; plain tomato fails text contrast.

### Don't:
- **Don't** use blue (`#3b82f6`, `#eff6ff`) for active, selected or focus states.
- **Don't** add gradients, including tomato → sandy; and never purple, cyan or pink ones (`#667eea`, `#764ba2`, `#06b6d4`, `#fa709a`).
- **Don't** put two tomato fills on the same surface; demote one to secondary or petróleo.
- **Don't** add a second typeface to the interface.
- **Don't** make cards float at rest with large shadows; large shadows are for modals only.
- **Don't** communicate priority or due status with color alone.
- **Don't** put a colored bar on one side of a rounded container; use a full border, a tint or a labeled chip.
- **Don't** use text glyphs or emoji as interface icons; use the Heroicons set already in the app (user-chosen category emoji are content, not icons).

### Email exception
Account emails (`supabase/templates/`) use Arial and pixel sizes, because email clients do not load system font stacks or rem units reliably. They keep the palette.
