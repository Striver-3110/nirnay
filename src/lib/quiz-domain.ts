import { z } from "zod";
import { QUESTION_TYPES, inferQuestionType } from "@/lib/question-taxonomy";

export const GsPaperSchema = z.enum(["GS1", "GS2", "GS3", "GS4"]);

export const QuizQuestionSchema = z.object({
  gs: GsPaperSchema,
  subject: z.string().min(1).max(48),
  topic: z.string().min(1).max(96),
  question: z.string().min(12).max(1600),
  options: z.array(z.string().min(1).max(500)).length(4),
  answer: z.number().int().min(0).max(3),
  explanation: z.string().min(30).max(1800),
  questionType: z.enum(QUESTION_TYPES).optional(),
  cognitiveSkill: z.enum(["Recall", "Inference", "Interpretation", "Relationship analysis", "Precision", "Application", "Calculation"]).optional(),
  difficultyMechanism: z.string().max(160).optional(),
  syllabusTopic: z.string().min(1).max(160).optional(),
  pyqTheme: z.string().max(240).optional(),
  source: z.object({
    title: z.string().min(1).max(240),
    url: z.string().url().refine((value) => value.startsWith("https://")),
  }),
});

export const QuizQuestionsSchema = z.array(QuizQuestionSchema).length(10);

export const BriefingItemSchema = z.object({
  title: z.string().min(1).max(240),
  summary: z.string().min(20).max(1600),
  subject: z.string().min(1).max(48),
  syllabusTopic: z.string().min(1).max(160),
  importance: z.enum(["High", "Medium"]),
  keyPoints: z.array(z.string().min(1).max(500)).min(1).max(5),
  pyqTheme: z.string().max(240),
  sources: z.array(z.object({ title: z.string().min(1).max(240), url: z.string().url().refine((url) => url.startsWith("https://")) })).min(1).max(4),
});

export const GeneratedPaperSchema = z.object({
  questions: QuizQuestionsSchema,
  briefing: z.array(BriefingItemSchema).min(3).max(8),
}).superRefine((paper, ctx) => {
  paper.questions.forEach((question, index) => {
    if (!question.questionType || !question.cognitiveSkill || !question.syllabusTopic) {
      ctx.addIssue({ code: "custom", path: ["questions", index], message: "Generated questions must include type, skill and syllabus topic" });
    }
  });
});

export const DailyQuizSchema = z.object({
  quiz_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  questions: QuizQuestionsSchema,
  model: z.string().min(1),
  generated_at: z.string().min(1),
  briefing: z.array(BriefingItemSchema).optional().default([]),
});

export const AnswerMapSchema = z.record(z.string(), z.number().int().min(0).max(3));

const LegacyEntrySchema = z.object({
  answers: AnswerMapSchema.optional().default({}),
  score: z.number().int().min(0),
  total: z.number().int().min(0),
  done: z.boolean(),
  on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const LegacyBackupSchema = z.record(z.string(), LegacyEntrySchema);

export type GsPaper = z.infer<typeof GsPaperSchema>;
export type QuizQuestion = z.infer<typeof QuizQuestionSchema>;
export type DailyQuiz = z.infer<typeof DailyQuizSchema>;
export type BriefingItem = z.infer<typeof BriefingItemSchema>;

export function questionTypeLabel(question: QuizQuestion) {
  return question.questionType ?? inferQuestionType(question.question);
}

export type QuizGenerationResult = {
  status: "ready" | "running" | "paused" | "error";
  quiz: DailyQuiz | null;
  message: string;
  pauseReason: string | null;
};

export const GS_PAPERS: Array<{
  id: GsPaper;
  title: string;
  focus: string;
  accent: string;
}> = [
  { id: "GS1", title: "Culture, history & geography", focus: "Society and the world around us", accent: "chart-1" },
  { id: "GS2", title: "Polity & governance", focus: "Constitution, institutions and policy", accent: "chart-2" },
  { id: "GS3", title: "Economy & environment", focus: "Development, science and security", accent: "chart-3" },
  { id: "GS4", title: "Ethics & integrity", focus: "Values, aptitude and public service", accent: "chart-4" },
];

export function parseAnswers(value: unknown): Record<string, number> {
  const parsed = AnswerMapSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

export function indiaDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

export function shiftIsoDate(date: string, offset: number): string {
  const shifted = new Date(`${date}T12:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + offset);
  return shifted.toISOString().slice(0, 10);
}

export function formatLongDate(date: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "full",
    timeZone: "Asia/Kolkata",
  }).format(new Date(`${date}T12:00:00+05:30`));
}