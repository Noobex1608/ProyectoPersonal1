---
version: 1
slug: "src-views-studymodeview-vue"
primary_target: "src/views/StudyModeView.vue"
related_targets: ["src/components/PDFUploader.vue","src/components/ExamGenerator.vue","src/components/MindMapViewer.vue"]
---

# Modo Estudio (StudyModeView)

Scope: the `/study` route with the components it hosts: PDFUploader, ExamGenerator (plus exam history) and MindMapViewer. Mode: Operate. Build path: code-led (locked HTML sketch `.impeccable/mocks/decision/mesa.html`).

Audience: a student preparing upcoming deliveries (exams, essays, reports), on desktop first and phone second.
Job: pick what is due, study its material, and practise it, without switching tabs.
Confirmed answers: entry point "Desde una tarea" (upcoming tasks first); scope "Toda la vista" (page and the three hosted components restyled); pomodoro "Siempre visible" (one shared timer, visible across routes while running).
Constraints: DESIGN.md world unchanged (tomato for the one action, tomato only on the Pomodoro timer and its start button, study tools in petróleo, no gradients, status pairs on washes, Heroicons only, Paper cards on Mist); the useStudyMode API, the Supabase calls and the exam flow keep working.
Unresolved: none.

## Direction contract

THESIS: Study Mode is a three-column work table: deliveries, material and practice side by side. It refuses the old tab strip that hid each tool behind the others, and the hero banner with a sidebar timer.
OWN-WORLD: Paper header band with the page title, the selected delivery and the pomodoro (tabular numeral, solid tomato track, Pause/Reset). Below, three full-height columns split by 1px Mist rules, each with a small uppercase column header and a tomato count. Delivery rows are compact; the selected one has a tomato inset bar on a tomato wash. Segmented controls switch tools inside a column. Status chips use their washes.
STORY: The student sees the deliveries ordered by urgency and picks one (or "Otro tema"). The material column explains it or analyses a PDF. The practice column generates an exam from that same source, grades it and lists past scores. The pomodoro runs above it all and keeps running on other pages.
FIRST VIEWPORT: Header 77px: "Mesa de estudio" with the selected delivery and countdown, pomodoro at right. Columns 320px | 1fr | 1fr filling the viewport height at 1440×900. The primary action is "Explicar" / "Analizar PDF" in the material column. Mobile: header, delivery list as a horizontal strip, then Material/Práctica as a two-segment switch.
FORM: Mesa de trabajo (three-column editor table), position 6 of 7 on the ordered list; seed:a052ea47f6d4c772
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
