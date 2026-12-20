<div align="center">

# Turnu

**An AI companion for nursing students.**
It helps each student see what they actually need to focus on and what's really holding their results back, by getting to know the student and not just the course material.

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![Postgres](https://img.shields.io/badge/Postgres-16_+_pgvector-4169E1?logo=postgresql&logoColor=white)
</div>

---

## Contents

- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Stack](#stack)
- [Run it locally](#run-it-locally)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Data and privacy](#data-and-privacy)
- [Deploy](#deploy)
- [Before real students](#before-real-students)

The interface is in European Portuguese, because it's built for nursing students in Portugal.

---

## What it does

| Area | Route | What it does |
|---|---|---|
| **Today** | `/` | The day's review and the next session on the student's path. Five-minute sessions, with new questions each time. |
| **Plan** | `/plano` | The student picks what each exam covers and gets a day-by-day plan that adjusts to their results, with a mock exam the day before. |
| **Notes** | `/materiais` | PDF upload with topics extracted automatically. Private by default, shareable with the rest of the course. |
| **Tutor** | `/tutor` | Questions about the material, answered only from the student's notes and citing the page. It adapts to the student's weak spots. |
| **Mock exams** | `/simulados` | Scoped to the exam, timed, with multiple choice and open answers. Mistakes go into the review. |
| **Progress** | `/progresso` | Mastery per topic, weekly consistency and whether the student will be ready in time for the exam. |
| **Summaries** | `/resumos` | Summaries with sources, editable and exportable as `.md` or PDF. |
| **Flashcards** | `/cartas` | Spaced-repetition decks with export to Anki. |
| **Dosage calculations** | `/calculos` | Practice for doses, infusions and drops per minute, graded by code rather than by the AI. |
| **Clinical cases** | `/casos` | Care plans using ICNP nursing language. |
| **Clinical placement** | `/ensino-clinico` | Procedure guides to prepare for a shift. |
| **Admin** | `/admin` | Usage, retention, AI failures and problems reported by students. |

### Learning rules

| Concept | Rule |
|---|---|
| **Grading** | Every session is saved and graded on the server. If the AI fails, the answer stays "ungraded" and doesn't count. |
| **Mastered** | Two sessions in a row at 80% or more, on different days and with different questions. |
| **Review** | Spaced repetition over mistakes from sessions and mock exams. |

---

## How it works

```mermaid
flowchart LR
    A[Student] --> B[Turnu app]
    B --> D[(Database)]
    B --> F[AI]
```

1. The student uploads their notes as PDFs. The app splits them into passages and stores them in the database.
2. When the student asks something or starts a session, the app finds the right passages and sends them to the AI with the question.
3. The AI answers only from those passages, and the app shows which page the answer came from.
4. Each student has a daily limit of AI requests, to keep costs under control.

---

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) · React 19 · TypeScript |
| UI | Tailwind CSS 4 · Lucide |
| Database | Postgres 16 · pgvector · Drizzle ORM |
| AI | OpenAI SDK · Anthropic SDK |
| Embeddings | transformers.js (`multilingual-e5-small`) |
| PDF | unpdf |
| Email | Resend |

---

## Run it locally

**Requirements:** Node 24 and Postgres 16 with the pgvector extension.

```bash
createdb turnu
npm install
cp .env.example .env.local
npm run db:setup   # creates or updates the schema (idempotent)
npm run dev
```

Open <http://localhost:3000> and click **Entrar em modo demo** to use a test profile without signing up.

> [!NOTE]
> The first time a PDF is ingested, the embeddings model is downloaded (~120 MB).

---

## Configuration

Every variable is documented in [`.env.example`](.env.example).

| Variable | Required | Description |
|---|:---:|---|
| `DATABASE_URL` | ✅ | Postgres connection string. |
| `TURNU_PROVIDER` | Production | `openai` or `anthropic`. Locally it uses the Codex CLI by default. |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | Production | Key for the chosen provider. |
| `TURNU_MODEL` | — | Model to use (`gpt-6-luna` by default with OpenAI). |
| `TURNU_DAILY_AI_LIMIT` | — | AI requests per student per day. Defaults to `150`. |
| `TURNU_APP_URL` | Production | Public URL, used in login links. On Render it falls back to `RENDER_EXTERNAL_URL`. |
| `SMTP_USER` · `SMTP_PASS` | Production | Sends login links over SMTP (Gmail by default: the address and an app password). `SMTP_HOST` and `SMTP_PORT` change the server. |
| `RESEND_API_KEY` · `MAIL_FROM` | — | Alternative to SMTP, used first when set. `MAIL_FROM` is also the SMTP sender. With neither, the link is shown on screen when running locally. |
| `TURNU_ADMINS` | — | Comma-separated emails with access to `/admin`. |
| `TURNU_TEST_PHASE` | — | `1` turns on the test phase: feedback button, banner, click logging with consent, and admin sign-in through `npm run admin:link`. |
| `SUPABASE_URL` · `SUPABASE_SERVICE_ROLE_KEY` | Production | Stores files (original PDFs and screenshots) in a private Supabase Storage bucket. Without them, files go to disk. |
| `SUPABASE_BUCKET` | — | Bucket name. Defaults to `turnu`. |
| `TURNU_STORAGE_DIR` | — | Folder for files when there's no Supabase. Defaults to `./storage`. |
| `TURNU_MIN_SIM` | — | Relevance threshold for search. Defaults to `0.83`. |

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server. |
| `npm run build` · `npm start` | Production build and server. |
| `npm run db:setup` | Applies `db/init.sql` to the database. |
| `npm run check:isolation` | Uses two test students to prove that neither can see the other's data. |
| `npm run admin:link` | One-time admin sign-in link for the test phase (`-- --prod <url>` for production). |
| `npm run storage:setup` | Creates the private Supabase bucket and tests writing, reading and deleting. |
| `npm run typecheck` | Type check. |
| `npm run lint` | ESLint. |

---

## Project structure

```text
turnu/
├── db/init.sql          # database schema (source of truth)
├── scripts/             # student isolation, admin, storage
├── public/              # static images
└── src/
    ├── app/
    │   ├── (app)/       # signed-in screens: Today, Plan, Tutor, Mock exams…
    │   ├── api/         # streaming Tutor, flashcard export, documents
    │   ├── entrar/      # login and onboarding
    │   └── sessao/      # study sessions
    ├── components/      # shared UI
    ├── db/              # Drizzle client and schema
    └── lib/             # domain: search, ingestion, plan, review, AI, quotas
```

---

## Data and privacy

| Data | Where it lives |
|---|---|
| Student profile (name, email, year, goals) | Postgres |
| Notes | PDF in file storage; text and vectors in Postgres |
| Progress, sessions, Tutor conversations | Postgres |
| Sent to the AI provider | The question, relevant passages from the notes and recent conversation history. Never the student's name or email. |

---

## Deploy

`render.yaml` is a Render Blueprint: a Node service in Frankfurt on the free plan, built with `npm ci && npm run build` (which also downloads the embeddings model), with a health check at `/api/health` and an automatic deploy on every push to `main`.

1. On Render: New → Blueprint → this repository.
2. Fill in the secrets Render asks for (the `sync: false` ones): `DATABASE_URL` (Supabase, Session pooler), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TURNU_ADMINS` and, once you have them, `OPENAI_API_KEY`, `SMTP_USER` and `SMTP_PASS`. Without `OPENAI_API_KEY`, the app says the AI isn't active yet instead of throwing an error.
3. Set up the database once with `DATABASE_URL=… npm run db:setup` (`init.sql` is idempotent).

Memory: the local embeddings model takes about 700 MB, so the free plan (512 MB) isn't enough to run the app for real.

---

## Before real students

- [ ] EU hosting: managed Postgres with pgvector (Supabase, Frankfurt) and the app in a Node container.
- [ ] PDFs in object storage instead of local disk.
- [ ] An API key from the AI provider, with a signed DPA.
- [ ] Email sending configured (Resend).
- [ ] GDPR: consent, privacy policy, account deletion and data export, and conversation retention.
- [ ] A warning in the Tutor not to enter real patient data.
- [ ] One course validated with real notes and students.
