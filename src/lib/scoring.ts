import type { QuizQuestion } from "@/lib/quiz-domain";
import { questionTypeLabel } from "@/lib/quiz-domain";

export const MARKS_PER_QUESTION = 2;
export const NEGATIVE_MARKING_FRACTION = 1 / 3;

export type AnswerMap = Record<string, number>;

export function scoreQuestion(
  selectedOption: number | undefined,
  correctOption: number,
): number {
  if (selectedOption === undefined) return 0;
  return selectedOption === correctOption
    ? MARKS_PER_QUESTION
    : -(MARKS_PER_QUESTION * NEGATIVE_MARKING_FRACTION);
}

export function summarizeAnswers(questions: QuizQuestion[], answers: AnswerMap) {
  return questions.reduce(
    (summary, question, index) => {
      const selectedOption = answers[String(index)];
      if (selectedOption === undefined) return summary;

      summary.answered += 1;
      if (selectedOption === question.answer) summary.correct += 1;
      else summary.incorrect += 1;
      summary.netScore += scoreQuestion(selectedOption, question.answer);
      return summary;
    },
    { answered: 0, correct: 0, incorrect: 0, netScore: 0 },
  );
}

export function accuracyBreakdown(papers: Array<{ questions: QuizQuestion[]; answers: AnswerMap }>, dimension: "type" | "topic") {
  const counts = new Map<string, { label: string; correct: number; attempted: number; accuracy: number }>();
  for (const paper of papers) {
    paper.questions.forEach((question, index) => {
      const answer = paper.answers[String(index)];
      if (answer === undefined) return;
      const label = dimension === "type" ? questionTypeLabel(question) : `${question.subject} · ${question.syllabusTopic ?? question.topic}`;
      const row = counts.get(label) ?? { label, correct: 0, attempted: 0, accuracy: 0 };
      row.attempted += 1;
      if (answer === question.answer) row.correct += 1;
      row.accuracy = Math.round(100 * row.correct / row.attempted);
      counts.set(label, row);
    });
  }
  return [...counts.values()].sort((a, b) => b.attempted - a.attempted || a.label.localeCompare(b.label));
}