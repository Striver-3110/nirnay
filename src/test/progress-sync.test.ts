import { describe, expect, it } from "vitest";
import { mergeCloudProgress, type DayProgress } from "@/lib/progress-sync";
import { practiceQuiz } from "@/lib/sample-quiz";

const date = "2026-12-07";
const saved: DayProgress = { answers: { "0": 1 }, completed: false, completedOn: null, score: 0, answered: 1, total: 10, bookmarks: [] };

describe("cloud progress hydration", () => {
  it("never deselects an answer changed while the cloud read is in flight", () => {
    const edited = { ...saved, answers: { "0": 2 } };
    const merged = mergeCloudProgress({ [date]: edited }, { [date]: saved }, new Set([date]), {});
    expect(merged[date]?.answers["0"]).toBe(2);
  });
  it("preserves local bookmarks when loading cloud answers", () => {
    const merged = mergeCloudProgress({ [date]: { ...saved, bookmarks: [4] } }, { [date]: saved }, new Set(), {});
    expect(merged[date]?.bookmarks).toEqual([4]);
    expect(merged[date]?.answers["0"]).toBe(1);
  });
  it("scores loaded answers against the actual paper", () => {
    const merged = mergeCloudProgress({}, { [date]: { ...saved, answers: { "0": 2 } } }, new Set(), { [date]: practiceQuiz(date) });
    expect(merged[date]?.score).toBe(1);
  });
});