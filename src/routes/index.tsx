import { createFileRoute } from "@tanstack/react-router";
import { LearningDashboard } from "@/components/learning-dashboard";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "UPSC Daily Practice | Prelims study journal" },
      { name: "description", content: "A daily UPSC Prelims practice paper with GS1–GS4 questions, negative marking, explanations, and a personal progress tracker." },
      { property: "og:title", content: "UPSC Daily Practice" },
      { property: "og:description", content: "Practice one UPSC Prelims paper each day, review your answers, and build a lasting study streak." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LearningDashboard,
});
