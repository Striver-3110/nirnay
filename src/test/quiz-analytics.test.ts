import { describe, expect, it } from "vitest";
import { accuracyBreakdown } from "@/lib/scoring";
import { GeneratedPaperSchema, DailyQuizSchema } from "@/lib/quiz-domain";
import { practiceQuiz, PRACTICE_QUESTIONS } from "@/lib/sample-quiz";
import { QUESTION_TYPES } from "@/lib/question-taxonomy";

describe("question classification and accuracy", () => {
  it("covers all 48 supplied question types", () => { expect(new Set(QUESTION_TYPES).size).toBe(48); });
  it("reports type accuracy using correct divided by attempted, excluding blank answers", () => {
    const rows = accuracyBreakdown([{ questions: PRACTICE_QUESTIONS, answers: { "0": 2, "9": 0 } }], "type");
    expect(rows).toEqual([{ label: "How many correct", correct: 1, attempted: 2, accuracy: 50 }]);
  });
  it("reports syllabus topic accuracy independently", () => {
    const rows = accuracyBreakdown([{ questions: PRACTICE_QUESTIONS, answers: { "0": 2, "1": 0 } }], "topic");
    expect(rows.find((row) => row.label === "Polity · Money Bills")).toMatchObject({ correct: 1, attempted: 1, accuracy: 100 });
    expect(rows.find((row) => row.label === "Economy · Monetary policy")).toMatchObject({ correct: 0, attempted: 1, accuracy: 0 });
  });
  it("keeps old saved papers readable without new metadata", () => {
    expect(DailyQuizSchema.safeParse(practiceQuiz("2026-12-07")).success).toBe(true);
  });
  it("rejects newly generated questions lacking type, skill or syllabus", () => {
    expect(GeneratedPaperSchema.safeParse({ questions: PRACTICE_QUESTIONS, briefing: [] }).success).toBe(false);
  });
});