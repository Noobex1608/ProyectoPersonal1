---
version: 1
slug: "supabase-templates-confirmacion-html"
primary_target: "supabase/templates/confirmacion.html"
related_targets: ["supabase/templates/recuperar-contrasena.html"]
---

# Account emails (Supabase Auth)

Scope: account confirmation and password recovery emails. Mode: Operate (the reader completes one action: confirm the account / reset the password). Build path: code-led (no image generation).

Audience: a student who just signed up (or asked for a password reset) and opens the email on a phone or a desktop mail client.
Job: confirm in one tap; for confirmation, also understand in a few lines what Apunta is.
Constraints: email HTML (tables, inline styles, Arial, px, no web fonts, no CSS variables, no images); Supabase variables `{{ .ConfirmationURL }}`, `{{ .Email }}`, `{{ .SiteURL }}`, `{{ .Data.full_name }}`; Spanish, informal "tú", warm companion tone.
Chosen structure: "Sobria y centrada" (user choice from three dealt structures).

## Direction contract

THESIS: A short note from a study companion, not a system notice. Refuses the boxed banner header with a colored band and a generic "Confirm your email" card.
OWN-WORLD: Mist page, one paper sheet with 16px corners and a hairline cloud border; wordmark "Apunta" with a tomato clipboard mark drawn in table cells; Ink text, Slate support; one strong-tomato button (white text, 6px corners); tomato-wash panel with three short lines; no gradient bands.
STORY: The reader sees their name, understands one tap finishes sign-up, taps the button, and learns Apunta joins deadlines, Telegram reminders and AI study help. Recovery: understands someone asked to reset, taps, or ignores.
FIRST VIEWPORT: Centered wordmark at top; greeting "¡Ya casi está, {nombre}!" at 26px; one sentence; full-width-on-mobile button "Confirmar mi cuenta" within the first 320px of the sheet.
FORM: Centered single-column letter, position 7 of 7 on the ordered list; seed:8af35a45b23a5104.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
