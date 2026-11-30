import { describe, expect, it } from "vitest";

import { scoreQuestion, summarizeAnswers } from "@/lib/scoring";
import type { QuizQuestion } from "@/lib/quiz-domain";

const sampleQuestions: QuizQuestion[] = [
  {
    gs: "GS2",
    subject: "Polity",
    topic: "Parliamentary procedure",
    question: "Which statement best describes the role of a parliamentary committee?",
    options: ["A", "B", "C", "D"],
    answer: 1,
    explanation: "Committees examine proposals in detail and report to the House.",
    source: { title: "Daily source", url: "https://www.thehindu.com/news/national/" },
  },
  {
    gs: "GS3",
    subject: "Economy",
    topic: "Fiscal policy",
    question: "Which measure is most directly associated with fiscal policy?",
    options: ["A", "B", "C", "D"],
    answer: 2,
    explanation: "Fiscal policy uses public spending and taxation to influence the economy.",
    source: { title: "Daily source", url: "https://www.thehindu.com/business/Economy/" },
  },
];

describe("UPSC prelims scoring", () => {
  it("awards two marks for a correct answer", () => {
    expect(scoreQuestion(1, 1)).toBe(2);
  });

  it("deducts one-third of the two marks for a wrong answer", () => {
    expect(scoreQuestion(0, 1)).toBeCloseTo(-2 / 3);
  });

  it("awards zero for an unanswered question", () => {
    expect(scoreQuestion(undefined, 1)).toBe(0);
  });

  it("calculates a paper's net score from correct, wrong, and blank answers", () => {
    const summary = summarizeAnswers(sampleQuestions, { "0": 1, "1": 0 });
    expect(summary).toMatchObject({ answered: 2, correct: 1, incorrect: 1 });
    expect(summary.netScore).toBeCloseTo(4 / 3);
  });
});