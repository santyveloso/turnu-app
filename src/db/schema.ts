import {
  bigserial,
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

// Mirrors db/init.sql (source of truth). The generated tsv column is only queried via raw SQL.

export type Source = { chunkId: string; title: string; page: number; quote: string };
export type Segment = { text: string; sources: Source[] };

export type QuizQuestion = {
  /** "open" = frequência-style development question graded by the AI on submit. */
  type?: "mcq" | "open";
  question: string;
  options: string[];
  correct: number;
  explanation: string;
  chunkId: string | null;
  topicId?: string | null;
  keyPoints?: string[];
  modelAnswer?: string;
};

export type OpenGrade = { verdict: "certo" | "parcial" | "errado"; covered: string[]; missing: string[]; feedback: string } | { error: string };

export type CaseScenario = {
  title: string;
  patient: string;
  context: string;
  data: string[];
  prompt: string;
  chunkIds: string[];
};

export type CaseFeedback = {
  score: number;
  criteria: { name: string; score: number; comment: string }[];
  strengths: string[];
  gaps: string[];
  modelAnswer: string;
  sources: Source[];
};

export type ProcedureGuide = {
  title: string;
  found: boolean;
  materials: string[];
  steps: { step: string; why: string; source: Source | null }[];
  precautions: string[];
};

const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  year: integer("year").notNull().default(1),
  goal: integer("goal").notNull().default(60),
  color: text("color").notNull().default("blue"),
  focus: text("focus").array().notNull().default([]),
  persona: text("persona").notNull().default("explicador"),
  email: text("email"),
  /** Set when a login link sent to `email` is opened. Until then the address is only a claim. */
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  termsVersion: text("terms_version"),
  clickConsent: text("click_consent"),
  clickConsentAt: timestamp("click_consent_at", { withTimezone: true }),
  createdAt: created(),
});

export const authTokens = pgTable("auth_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  email: text("email").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: created(),
});

export const authSessions = pgTable("auth_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
});

export const courses = pgTable("courses", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  year: integer("year").notNull().default(1),
  semester: integer("semester").notNull().default(1),
  color: text("color").notNull().default("teal"),
  code: text("code"),
  userId: uuid("user_id"),
  createdAt: created(),
});

export const documents = pgTable("documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  fileName: text("file_name").notNull(),
  pages: integer("pages").notNull().default(0),
  status: text("status").notNull().default("processing"),
  error: text("error"),
  userId: uuid("user_id"),
  shared: boolean("shared").notNull().default(false),
  stored: boolean("stored").notNull().default(false),
  topicsStatus: text("topics_status").$type<"pending" | "running" | "done" | "failed">().notNull().default("pending"),
  topicsError: text("topics_error"),
  coverage: integer("coverage"),
  offTopic: text("off_topic").$type<"pending" | "kept">(),
  createdAt: created(),
});

export const chunks = pgTable("chunks", {
  id: uuid("id").primaryKey().defaultRandom(),
  documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  page: integer("page").notNull(),
  position: integer("position").notNull(),
  content: text("content").notNull(),
  embedding: vector("embedding", { dimensions: 384 }).notNull(),
});

export const conversations = pgTable("conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("Nova conversa"),
  persona: text("persona"),
  createdAt: created(),
});

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").$type<"user" | "assistant">().notNull(),
  content: text("content").notNull(),
  segments: jsonb("segments").$type<Segment[]>(),
  createdAt: created(),
});

export const flashcards = pgTable("flashcards", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  front: text("front").notNull(),
  back: text("back").notNull(),
  chunkId: uuid("chunk_id").references(() => chunks.id, { onDelete: "set null" }),
  ease: real("ease").notNull().default(2.5),
  intervalDays: integer("interval_days").notNull().default(0),
  reps: integer("reps").notNull().default(0),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull().defaultNow(),
  deckId: uuid("deck_id"),
  createdAt: created(),
});

export const decks = pgTable("decks", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: created(),
});

export const quizzes = pgTable("quizzes", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  topic: text("topic"),
  questions: jsonb("questions").$type<QuizQuestion[]>().notNull(),
  answers: jsonb("answers").$type<number[]>(),
  score: real("score"),
  durationSec: integer("duration_sec"),
  examId: uuid("exam_id"),
  durationLimit: integer("duration_limit"),
  openGrades: jsonb("open_grades").$type<Record<number, OpenGrade>>(),
  createdAt: created(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
});

export const clinicalCases = pgTable("clinical_cases", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  scenario: jsonb("scenario").$type<CaseScenario>().notNull(),
  answer: text("answer"),
  feedback: jsonb("feedback").$type<CaseFeedback>(),
  createdAt: created(),
});

export const procedures = pgTable("procedures", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  query: text("query").notNull(),
  guide: jsonb("guide").$type<ProcedureGuide>().notNull(),
  createdAt: created(),
});

export const calcAttempts = pgTable("calc_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  correct: boolean("correct").notNull(),
  createdAt: created(),
});

export const exams = pgTable("exams", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  label: text("label").notNull().default("Exame"),
  topicIds: uuid("topic_ids").array(),
});

export const activity = pgTable("activity", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  xp: integer("xp").notNull().default(0),
  createdAt: created(),
});

export const studySessions = pgTable("study_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  nodeKey: text("node_key").notNull(),
  total: integer("total").notNull(),
  correct: integer("correct").notNull(),
  bestCombo: integer("best_combo").notNull().default(0),
  durationSec: integer("duration_sec").notNull().default(0),
  variant: integer("variant").notNull().default(0),
  graded: integer("graded"),
  createdAt: created(),
});

export const sessionRuns = pgTable("session_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  nodeKey: text("node_key").notNull(),
  variant: integer("variant").notNull().default(0),
  items: jsonb("items").notNull(),
  grades: jsonb("grades").$type<Record<string, OpenGrade>>().notNull().default({}),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: created(),
});

export const nodeProgress = pgTable("node_progress", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  nodeKey: text("node_key").notNull(),
  times: integer("times").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const nodeItems = pgTable("node_items", {
  nodeKey: text("node_key").primaryKey(),
  items: jsonb("items").notNull(),
  createdAt: created(),
});

export const topics = pgTable("topics", {
  id: uuid("id").primaryKey().defaultRandom(),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  documentId: uuid("document_id").references(() => documents.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  keyConcepts: text("key_concepts").array().notNull().default([]),
  pageStart: integer("page_start"),
  pageEnd: integer("page_end"),
  examWeight: integer("exam_weight").notNull().default(1),
  source: text("source").$type<"doc" | "programa">().notNull().default("doc"),
  unitTitle: text("unit_title"),
  position: integer("position").notNull().default(0),
  archived: boolean("archived").notNull().default(false),
  createdAt: created(),
});

export const reviewItems = pgTable("review_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  topicId: uuid("topic_id").references(() => topics.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  item: jsonb("item").notNull(),
  ease: real("ease").notNull().default(2.3),
  intervalDays: integer("interval_days").notNull().default(0),
  reps: integer("reps").notNull().default(0),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: created(),
});

export const topicProgress = pgTable("topic_progress", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  topicId: uuid("topic_id").notNull().references(() => topics.id, { onDelete: "cascade" }),
  correct: integer("correct").notNull().default(0),
  total: integer("total").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiCalls = pgTable("ai_calls", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: uuid("user_id"),
  kind: text("kind").notNull(),
  provider: text("provider").notNull(),
  ms: integer("ms").notNull(),
  ok: boolean("ok").notNull(),
  error: text("error"),
  createdAt: created(),
});

export const summaries = pgTable("summaries", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: uuid("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  topicId: uuid("topic_id"),
  title: text("title").notNull(),
  content: text("content").notNull(),
  sources: jsonb("sources").$type<Source[]>().notNull().default([]),
  createdAt: created(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id"),
  kind: text("kind").notNull(),
  reason: text("reason").notNull(),
  note: text("note"),
  screenshot: text("screenshot"),
  context: jsonb("context").$type<Record<string, unknown>>().notNull().default({}),
  resolved: boolean("resolved").notNull().default(false),
  createdAt: created(),
});

/** Actions without content: what happened, never what the student wrote. Kept 90 days. */
export const eventLog = pgTable("event_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  props: jsonb("props").$type<Record<string, string | number | boolean | null>>().notNull().default({}),
  path: text("path"),
  createdAt: created(),
});

/** Server errors captured by instrumentation.onRequestError. Kept 90 days. */
export const appErrors = pgTable("app_errors", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  method: text("method"),
  route: text("route"),
  kind: text("kind"),
  message: text("message").notNull(),
  digest: text("digest"),
  stack: text("stack"),
  createdAt: created(),
});
