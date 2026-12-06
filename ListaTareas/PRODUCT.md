# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Students in general (any level, whether or not their school uses Moodle) who need to keep track of coursework, deadlines and exams, and who study from their own course material (PDFs, notes, topics).

## Product Purpose

Apunta is a task manager for students first: capture assignments, set priorities and due dates, split work into subtasks and never miss a deadline. AI study tools sit on top of the task list to help prepare what the tasks ask for. Success means a student sees at a glance what is due, gets warned in time about urgent work, and can turn a task into study material without leaving the app.

## Positioning

Tasks and studying live in the same place: an assignment can be imported from Moodle, reminded over Telegram, and studied for with AI built on the student's own documents (PDF Q&A, mind maps, generated exams), instead of a generic to-do list plus separate study apps.

## Operating Context

- Students use it alongside their school's LMS; Moodle deadlines can be synced in via a calendar URL.
- Urgent tasks due within 72 hours trigger a Telegram message (account linked from the profile with a one-time code). Email is used only for account emails (sign-up confirmation, password recovery), not for reminders.
- Used on desktop and phone browsers; deployed on Vercel.

## Capabilities and Constraints

- Tasks: create, edit, complete, delete; priority (low, medium, high, urgent); status (pending, in progress, completed); due dates; categories; tags; subtasks.
- Dashboard with pending, completed and overdue overview, productivity chart and daily summary; conflict detection between deadlines.
- Study mode: study sessions, AI tutor, PDF upload with question answering (RAG over the user's PDFs), concept explanations, mind maps, exam generation, AI subtask generation.
- AI runs through server-side Supabase Edge Functions (Gemini, Groq); no AI keys in the browser.
- Stack: Vue 3, TypeScript, Pinia, Vue Router, Vite; Supabase (Auth, Postgres with RLS, pgvector, Edge Functions).
- Interface language: Spanish.
- Terminology: "tarea" (task), "subtarea", "categoría", "etiqueta", "modo estudio", "urgente".

## Brand Commitments

- Name: **Apunta**. The repository folder (`ListaTareas/`) and the Vercel project (`proyecto-personal1`) keep their old technical names.
- Logo: the «A» with a check mark on a tomato tile (`public/favicon.svg`, `src/components/BrandMark.vue`); see DESIGN.md › Brand mark.

## Evidence on Hand

- None: no testimonials, user numbers, school partnerships or press. Future work must not invent them.

## Product Principles

1. Tasks first: every study feature should start from, or lead back to, a task.
2. Deadlines are never a surprise: what is due and what is urgent is always visible, and reminders arrive where students already are (Telegram).
3. Study from your own material: AI answers are grounded in the student's documents and topics, not generic content.
4. The student's data is private: each user only sees their own tasks and documents.
