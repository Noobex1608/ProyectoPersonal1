---
version: 1
slug: "src-views-profileview-vue"
primary_target: "src/views/ProfileView.vue"
related_targets: ["src/components/TelegramIntegration.vue"]
---

# Perfil (ProfileView)

Scope: the `/profile` route and the TelegramIntegration component it hosts. Mode: Operate. Build path: code-led (locked HTML sketch `.impeccable/mocks/decision/puesta-a-punto.html`).

Audience: a student who uses Apunta for deliveries and expenses, on desktop and phone, who comes here to connect Telegram and Moodle or to change their name or reminders.
Job: see what is still missing to get the most out of Apunta, and finish it one step at a time; later, manage each connection from the same place.
Confirmed answers: structure "Puesta a punto" (four steps with progress, the next missing step open).
Constraints: DESIGN.md world unchanged (tomato for the one action, tomato→sandy gradient only on the progress track, status pairs on washes plus a word, Heroicons only, Paper cards on Mist, full-pill chips); no emoji, no native alert/confirm; the Supabase calls, the one-time link code flow and useMoodleSync keep working. The reminder copy states what the backend really does (urgent tasks under 72 h, Sunday summary); the unused daily-time field is not shown. The weekly budget is edited in Gastos; the profile only reports it and links there.
Unresolved: account deletion is still not implemented server-side; the UI keeps the existing behaviour behind an in-page confirmation.

## Direction contract

THESIS: The profile is a setup checklist: four numbered steps with a progress bar, the first missing step open. It refuses the old stacked settings card with emoji headings, the green Moodle block and the gradient Telegram banner.
OWN-WORLD: Mist page, an 880px column. A greeting h1 with one line saying what is missing, then a gradient progress track with "2 de 4 listos". Each step is a Paper card: numbered circle (success solid when done, tomato solid when open, dashed gray when pending), title, one-line summary, and a pill status (Hecho, Siguiente, Pendiente). The open card has a tomato-tint border and its body indented under the title. Account footer below a hairline.
STORY: The student lands and reads how many steps are done. The next missing step is already open: Telegram offers the deep link or a six-digit code with its countdown; Moodle asks for the iCal link with the how-to; Avisos is a switch with the real reminder rules and the current budget. Done steps collapse to their summary and reopen with "Cambiar". When all four are done the heading says so and the page becomes a summary of connections.
FIRST VIEWPORT: Greeting h1 2rem, lead line, progress track, then the four step cards with the next missing one expanded, footer visible at 1440×900. Mobile: same order, one column, step bodies stack their two methods.
FORM: Puesta a punto (setup checklist), position 5 of 7 on the ordered list; seed:bc6e19e8401189e8
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
