import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { indiaDateString } from "@/lib/quiz-domain";
import { practiceQuiz } from "@/lib/sample-quiz";

const mocks = vi.hoisted(() => {
  let resolveDaily: (value: unknown) => void = () => {};
  const daily = new Promise((resolve) => { resolveDaily = resolve; });
  return { resolveDaily, daily, upsert: vi.fn().mockResolvedValue({ error: null }), from: vi.fn(), loadQuiz: vi.fn(), user: { id: "test-learner" } };
});

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/quiz.functions", () => ({ getDailyQuiz: mocks.loadQuiz, generateTodayQuiz: vi.fn() }));
vi.mock("@/components/app-auth-provider", () => ({ useAppAuth: () => ({ user: mocks.user, ready: true, signOut: vi.fn() }) }));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: {} } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from, auth: { getSession: async () => ({ data: { session: { user: mocks.user } } }) } } }));

import { LearningDashboard } from "@/components/learning-dashboard";

afterEach(cleanup);

describe("signed-in dashboard sync regression", () => {
  it("keeps a selected answer through delayed hydration, persists it and does not refetch on answer changes", async () => {
    window.localStorage.clear();
    const date = indiaDateString();
    const quiz = { ...practiceQuiz(date), model: "saved-test-paper" };
    mocks.loadQuiz.mockResolvedValue({ quiz, isPractice: false, available: [date], archive: [quiz] });
    mocks.from.mockImplementation((table: string) => ({
      select: () => ({ order: () => table === "user_daily_progress" ? mocks.daily : Promise.resolve({ data: [], error: null }) }),
      upsert: mocks.upsert,
    }));
    const view = render(<LearningDashboard />);
    await waitFor(() => expect(mocks.loadQuiz).toHaveBeenCalled());
    fireEvent.click(view.getByRole("button", { name: /All three/ }));
    await act(async () => {
      mocks.resolveDaily({ data: [{ quiz_date: date, answers: {}, completed: false, completed_on: null }], error: null });
      await mocks.daily;
    });
    await waitFor(() => {
      const stored = JSON.parse(window.localStorage.getItem("upsc-daily-progress-v1") ?? "{}");
      expect(stored[date]?.answers["0"]).toBe(2);
      expect(mocks.upsert).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ answers: { "0": 2 } })]), { onConflict: "user_id,quiz_date" });
    });
    fireEvent.click(view.getByRole("button", { name: /Only two/ }));
    await waitFor(() => expect(mocks.upsert).toHaveBeenLastCalledWith(expect.arrayContaining([expect.objectContaining({ answers: { "0": 1 } })]), { onConflict: "user_id,quiz_date" }));
    expect(mocks.from.mock.calls.filter(([table]) => table === "user_legacy_progress")).toHaveLength(1);
  });
});