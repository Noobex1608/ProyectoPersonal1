---
version: 1
slug: "src-views-todosview-vue"
primary_target: "src/views/TodosView.vue"
related_targets: ["src/components/TodoItem.vue","src/components/AIAssistantPanel.vue"]
---

# Tareas (TodosView)

Scope: the task list route `/todos` with its row component and the AI assistant panel it hosts. Mode: Operate. Build path: code-led (Operate surface).

Audience: a student checking what is due, several times a day, on desktop and phone.
Job: see what to do now, ordered by urgency; complete, edit or capture a task in seconds.
Confirmed answers: first job "Ver qué toca ahora"; AI panel "Llevarlo a un lado" (side column on desktop, a button on mobile); density "Compacta" (description shown when the task opens).
Constraints: DESIGN.md world unchanged (tomato for the one action, status pairs, Heroicons, soft rest shadow); existing store API, TodoForm and delete flows keep working.
Unresolved: none.

## Direction contract

THESIS: The list is an agenda that counts down, not a filtered card pile. It refuses the stacked-card list with a filter bar on top and a gradient AI banner above everything.
OWN-WORLD: Mist ground, one Paper sheet holding the list; a vertical day rail with nodes (error ink for Vencidas, petróleo for Hoy, slate for later days, hollow for Sin fecha); compact 1px-divided rows; countdown numerals in a right column, tabular, weighted; tomato only on "Nueva tarea" and today's node/count; AI as a quiet Paper side card.
STORY: The student reads today's and overdue work first, ticks a task and watches it leave, captures a new one from the quick-add line, and opens an AI tool from the side without losing the list.
FIRST VIEWPORT: Header row: "Mis tareas" with a one-line count summary, "Nueva tarea" primary at right. Below: quick-add line, then status tabs plus search. Then the rail: Vencidas and Hoy groups visible above the fold at 1280×800. AI card at right, 300px, sticky. Mobile: header, quick-add, tabs, rail as sticky group bands; AI behind a header button.
FORM: Countdown rail agenda, position 4 of 7 on the ordered list; seed:d11a225d9a11a739
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
