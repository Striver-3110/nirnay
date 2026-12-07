import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { DailyQuizSchema, indiaDateString, type DailyQuiz } from "@/lib/quiz-domain";
import { practiceQuiz } from "@/lib/sample-quiz";

const DateInput = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

export const getDailyQuiz = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => DateInput.parse(input))
  .handler(async ({ data }): Promise<{ quiz: DailyQuiz; isPractice: boolean; available: string[]; archive: DailyQuiz[] }> => {
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const sb = createClient<Database>(process.env["SUPABASE_URL"]!, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const [row, list] = await Promise.all([
      sb.from("daily_quizzes").select("quiz_date,questions,briefing,model,generated_at").eq("quiz_date", data.date).maybeSingle(),
      sb.from("daily_quizzes").select("quiz_date,questions,briefing,model,generated_at").order("quiz_date", { ascending: false }).limit(90),
    ]);
    const available = (list.data ?? []).map((r) => r.quiz_date);
    const archive = (list.data ?? []).flatMap((paper) => {
      const validated = DailyQuizSchema.safeParse(paper);
      return validated.success ? [validated.data] : [];
    });
    const parsed = row.data ? DailyQuizSchema.safeParse(row.data) : null;
    if (parsed?.success) return { quiz: parsed.data, isPractice: false, available, archive };
    return { quiz: practiceQuiz(data.date), isPractice: true, available, archive };
  });

export const generateTodayQuiz = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { runDailyQuizGeneration } = await import("@/lib/quiz-generator.server");
    return runDailyQuizGeneration(indiaDateString(), { manual: true });
  });
