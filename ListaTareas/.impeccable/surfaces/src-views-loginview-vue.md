---
version: 1
slug: "src-views-loginview-vue"
primary_target: "src/views/LoginView.vue"
related_targets: ["src/views/SignupView.vue","src/views/ForgotPasswordView.vue","src/views/ResetPasswordView.vue","src/components/auth/AuthLayout.vue"]
---

## Scope

Access screens: /login (with the two-step code state), /signup, /forgot-password, /reset-password. Mode: Operate (sign in fast), with a first-time visitor who should understand what Apunta does at a glance.

## Brief

- Audience: students returning to sign in, and first-timers arriving from a shared link.
- Job: enter (or create an account / recover access) in seconds; secondarily show what Apunta does.
- Proof/content: only an example week, clearly labelled «Ejemplo». No invented numbers, users or testimonials.
- Constraints (user): must stay light and fast on phones, must not read as a landing page, must keep the calm palette (tomato only on the submit), must not invent data.

## Direction contract

THESIS: Opening Apunta starts with today. The date leads and the student's week is laid out the way Apunta orders it; it refuses the category default of a lone centred card on a blank background.

OWN-WORLD: Warm paper ground (#faf8f5), white form panel with a single line border, today's cell in petróleo wash with petróleo-ink numbers, other days on white with warm lines, status chips as text on wash (Urgente on error wash, En 3 días on amber wash), Figtree only, tabular figures for day numbers, tomato only on the submit button and the brand mark.

STORY: The visitor sees today's date and a week of example deliveries with their warnings, reads one line on what Apunta does (orders deliveries, warns by Telegram 72 h before, study mode one click away), and signs in or creates an account on the right.

FIRST VIEWPORT: Desktop: left two-thirds on paper with the brand at top-left, the weekday and the date at display scale (about 5.5rem) mid-left with one supporting sentence, a 7-day strip starting today below it and a small «Ejemplo» note at the bottom; right column (about 34rem) a white full-height panel with the heading, the fields and the tomato submit, vertically centred. Phone: brand and the date at about 2rem, then the form panel, then a 3-day strip and the note below the form.

FORM: Option 1 of my ordered list, «La fecha manda»; seed:9c0fb75daac453e9. Signature move: the week strip settles in day by day (short exponential ease-out, staggered), today's cell lands last in petróleo; still under reduced motion.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
