import type { QuizQuestion } from "@/lib/quiz-domain";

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