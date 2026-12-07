import type { DailyQuiz } from "@/lib/quiz-domain";
import { summarizeAnswers } from "@/lib/scoring";

export type DayProgress = { answers: Record<string, number>; completed: boolean; completedOn: string | null; score: number; answered: number; total: number; bookmarks: number[] };
export type ProgressMap = Record<string, DayProgress>;

/** Hydrate once per session. Local edits made during the read always win. */
export function mergeCloudProgress(current: ProgressMap, remote: ProgressMap, editedDates: ReadonlySet<string>, quizzes: Record<string, DailyQuiz>): ProgressMap {
  const next = { ...current };
  for (const [date, saved] of Object.entries(remote)) {
    if (editedDates.has(date)) continue;
    const quiz = quizzes[date];
    next[date] = {
      ...saved,
      score: quiz ? summarizeAnswers(quiz.questions, saved.answers).correct : saved.score,
      bookmarks: current[date]?.bookmarks ?? [],
    };
  }
  return next;
}