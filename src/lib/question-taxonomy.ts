export const QUESTION_TYPES = [
  "Two statements", "Three statements", "Four statements", "Five-plus statements",
  "How many correct", "One correct proposition", "Incorrect proposition",
  "Assertion–Reason (two statements)", "Assertion–Reason (three statements)",
  "Direct sequence", "Chronological arrangement", "Correctly matched rows",
  "List matching", "Matching with relationships", "Direct factual", "Identify a term",
  "Best description", "Best interpretation", "Definition", "Correct or incorrect pair",
  "Evidence → inference", "Statement → implication", "Three-statement relationship",
  "Assertion → support", "Assertion → contradiction", "Evidence → conclusion",
  "Underlying assumption", "Evidence → explanation", "Cause and effect", "Comparative inference",
  "Hypothetical situation", "Administrative case study", "Ethical dilemma",
  "Constitutional interpretation", "Legal application", "Policy evaluation",
  "Stakeholder reasoning", "Scenario → principle", "Multi-concept application",
  "Calculation", "Data reasoning", "NOT correct / EXCEPT", "Absolute-word framing",
  "Partially correct statements", "Scope-based elimination", "Multi-layered options",
  "Most appropriate answer", "Static–current affairs integration",
] as const;

export type QuestionType = typeof QUESTION_TYPES[number];

export function inferQuestionType(question: string): QuestionType {
  if (/how many/i.test(question)) return "How many correct";
  if (/assertion|statement[-\s]*i:.*statement[-\s]*ii:/is.test(question)) return "Assertion–Reason (two statements)";
  if (/not correct|incorrect|except/i.test(question)) return "NOT correct / EXCEPT";
  if (/chronolog/i.test(question)) return "Chronological arrangement";
  if (/match/i.test(question)) return "Correctly matched rows";
  if (/infer|inference/i.test(question)) return "Evidence → inference";
  if (/^3[.)]/m.test(question)) return "Three statements";
  if (/^2[.)]/m.test(question)) return "Two statements";
  if (/best defined|definition/i.test(question)) return "Definition";
  if (/civil servant|officer|recuses/i.test(question)) return "Scenario → principle";
  return "Direct factual";
}