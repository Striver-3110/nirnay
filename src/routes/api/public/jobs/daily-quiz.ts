import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { indiaDateString } from "@/lib/quiz-domain";

export const Route = createFileRoute("/api/public/jobs/daily-quiz")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { runDailyQuizGeneration } = await import("@/lib/quiz-generator.server");
        const result = await runDailyQuizGeneration(indiaDateString(), { manual: false });
        return Response.json({ status: result.status });
      },
    },
  },
});
