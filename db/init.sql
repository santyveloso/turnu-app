-- Turnu schema. Idempotent: `npm run db:setup`.
create extension if not exists vector;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  year int not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  year int not null default 1,
  semester int not null default 1,
  color text not null default 'teal',
  created_at timestamptz not null default now()
);

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  title text not null,
  file_name text not null,
  pages int not null default 0,
  status text not null default 'processing', -- processing | ready | failed
  error text,
  created_at timestamptz not null default now()
);

create table if not exists chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  page int not null,
  position int not null,
  content text not null,
  embedding vector(384) not null,
  tsv tsvector generated always as (to_tsvector('portuguese', content)) stored
);
create index if not exists chunks_course_idx on chunks(course_id);
create index if not exists chunks_tsv_idx on chunks using gin(tsv);
create index if not exists chunks_embedding_idx on chunks using hnsw (embedding vector_cosine_ops);

create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  title text not null default 'Nova conversa',
  created_at timestamptz not null default now()
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  role text not null, -- user | assistant
  content text not null,
  segments jsonb, -- assistant: [{ text, sources: [{ chunkId, title, page, quote }] }]
  created_at timestamptz not null default now()
);

create table if not exists flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  front text not null,
  back text not null,
  chunk_id uuid references chunks(id) on delete set null,
  ease real not null default 2.5,
  interval_days int not null default 0,
  reps int not null default 0,
  due_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists flashcards_due_idx on flashcards(user_id, due_at);

create table if not exists quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  topic text,
  questions jsonb not null, -- [{ question, options[], correct, explanation, chunkId }]
  answers jsonb,            -- number[] once submitted
  score int,
  duration_sec int,
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);

create table if not exists clinical_cases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  scenario jsonb not null,
  answer text,
  feedback jsonb,
  created_at timestamptz not null default now()
);

create table if not exists procedures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  query text not null,
  guide jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists calc_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null,
  correct boolean not null,
  created_at timestamptz not null default now()
);

create table if not exists exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  date date not null,
  label text not null default 'Exame'
);

-- Every study action lands here; drives streaks and the home feed.
create table if not exists activity (
  id bigserial primary key,
  user_id uuid not null references users(id) on delete cascade,
  kind text not null, -- tutor | flashcard | quiz | calc | case | procedure
  xp int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists activity_user_idx on activity(user_id, created_at);

-- Migrations for databases created before a column existed.
alter table activity add column if not exists xp int not null default 0;
alter table users add column if not exists goal int not null default 60;
alter table users add column if not exists color text not null default 'blue';
alter table users add column if not exists focus text[] not null default '{}';

-- Duolingo-style loop: finished sessions and per-node progress on the path.
create table if not exists study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  node_key text not null,
  total int not null,
  correct int not null,
  best_combo int not null default 0,
  duration_sec int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists study_sessions_user_idx on study_sessions(user_id, created_at);

create table if not exists node_progress (
  user_id uuid not null references users(id) on delete cascade,
  node_key text not null,
  times int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, node_key)
);

-- Generated question sets for sebenta nodes, cached so reopening a node costs nothing.
create table if not exists node_items (
  node_key text primary key,
  items jsonb not null,
  created_at timestamptz not null default now()
);

-- v3: real study. Topics come from sebenta extraction (source='doc') or the official UC programme (source='programa').
alter table users add column if not exists persona text not null default 'explicador';
alter table courses add column if not exists code text;

create table if not exists topics (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  document_id uuid references documents(id) on delete cascade,
  title text not null,
  summary text not null default '',
  key_concepts text[] not null default '{}',
  page_start int,
  page_end int,
  exam_weight int not null default 1, -- 1 normal, 2 costuma sair
  source text not null default 'doc',
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists topics_course_idx on topics(course_id, position);

-- Cross-session spaced repetition: anything answered wrong comes back on later days.
create table if not exists review_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  topic_id uuid references topics(id) on delete cascade,
  label text not null,
  item jsonb not null,
  ease real not null default 2.3,
  interval_days int not null default 0,
  reps int not null default 0,
  due_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists review_items_due_idx on review_items(user_id, due_at);

create table if not exists topic_progress (
  user_id uuid not null references users(id) on delete cascade,
  topic_id uuid not null references topics(id) on delete cascade,
  correct int not null default 0,
  total int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);
alter table topics add column if not exists unit_title text;

-- v4: Recoverable accounts, private materials, AI usage, server-side sessions, plans, outputs.
alter table users add column if not exists email text;
create unique index if not exists users_email_idx on users(lower(email));

create table if not exists auth_tokens (
  token_hash text primary key,
  email text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists auth_sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- null owner = UC library (curated / legacy); otherwise private unless shared with the UC.
alter table documents add column if not exists user_id uuid references users(id) on delete cascade;
alter table documents add column if not exists shared boolean not null default false;
alter table documents add column if not exists stored boolean not null default false;
alter table documents add column if not exists topics_status text not null default 'pending'; -- pending | running | done | failed
alter table documents add column if not exists topics_error text;
alter table documents add column if not exists coverage int; -- % of pages covered by extracted topics
alter table courses add column if not exists user_id uuid references users(id) on delete cascade;
alter table topics add column if not exists archived boolean not null default false;

create table if not exists ai_calls (
  id bigserial primary key,
  user_id uuid references users(id) on delete set null,
  kind text not null,
  provider text not null,
  ms int not null,
  ok boolean not null,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists ai_calls_user_idx on ai_calls(user_id, created_at);

-- Every played session with its items; the server grades from these, not from client claims.
create table if not exists session_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  node_key text not null,
  variant int not null default 0,
  items jsonb not null,
  grades jsonb not null default '{}',
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table study_sessions add column if not exists variant int not null default 0;
alter table study_sessions add column if not exists graded int; -- items that counted (AI failures excluded)

alter table exams add column if not exists topic_ids uuid[];

alter table quizzes add column if not exists exam_id uuid references exams(id) on delete set null;
alter table quizzes add column if not exists duration_limit int; -- minutes
alter table quizzes add column if not exists open_grades jsonb;

create table if not exists summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  topic_id uuid references topics(id) on delete set null,
  title text not null,
  content text not null,
  sources jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
alter table flashcards add column if not exists deck_id uuid references decks(id) on delete set null;

create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  kind text not null, -- question | grading | tutor | source | other
  reason text not null,
  note text,
  context jsonb not null default '{}',
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
-- Half points for partially right development answers.
alter table quizzes alter column score type real;
-- Tutor persona chosen for each conversation (null = the user's last choice).
alter table conversations add column if not exists persona text;

-- Email ownership: set when a login link sent to the address is opened (6/12/2026 security pass).
alter table users add column if not exists email_verified_at timestamptz;

-- Performance pass (7/12/2026): indexes for the lookups every page or chat turn does.
create index if not exists messages_conv_idx on messages(conversation_id, created_at);
create index if not exists conversations_user_idx on conversations(user_id, created_at);
create index if not exists chunks_document_idx on chunks(document_id, page);
create index if not exists topics_document_idx on topics(document_id);
create index if not exists documents_course_idx on documents(course_id);
create index if not exists summaries_user_idx on summaries(user_id);
create index if not exists quizzes_user_idx on quizzes(user_id);
create index if not exists auth_sessions_user_idx on auth_sessions(user_id);
create index if not exists auth_tokens_email_idx on auth_tokens(email, expires_at);

-- Fase de testes (15/12/2026): sebentas que não parecem de Enfermagem ficam por confirmar ('pending')
-- e fora das sessões, simulados e Tutor até o aluno escolher Manter ('kept').
alter table documents add column if not exists off_topic text;

-- Fase de testes (15/12/2026): aceitação dos termos e da política de privacidade. Quem não tem a versão atual
-- vê o ecrã de aceitação no próximo acesso.
alter table users add column if not exists terms_accepted_at timestamptz;
alter table users add column if not exists terms_version text;

-- Fase de testes (15/12/2026): registo de ações sem conteúdo (nunca texto do aluno, nomes de ficheiros ou
-- emails) e erros do servidor. Apagados ao fim de 90 dias (pruneLogs).
create table if not exists event_log (
  id bigserial primary key,
  user_id uuid references users(id) on delete cascade,
  name text not null,
  props jsonb not null default '{}',
  path text,
  created_at timestamptz not null default now()
);
create index if not exists event_log_user_idx on event_log(user_id, created_at);
create index if not exists event_log_name_idx on event_log(name, created_at);

create table if not exists app_errors (
  id bigserial primary key,
  user_id uuid references users(id) on delete set null,
  method text,
  route text,
  kind text,
  message text not null,
  digest text,
  stack text,
  created_at timestamptz not null default now()
);
create index if not exists app_errors_created_idx on app_errors(created_at);

-- Fase de testes (15/12/2026): feedback com captura de ecrã opcional (chave no storage privado).
alter table reports add column if not exists screenshot text;

-- Test phase: the student's choice about click logging ('yes' | 'no'; null = not asked yet).
alter table users add column if not exists click_consent text;
alter table users add column if not exists click_consent_at timestamptz;

-- Row Level Security on every table, with no policies: Supabase's Data API (anon/authenticated roles)
-- sees nothing. The app connects as the tables' owner, which RLS does not restrict.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;
