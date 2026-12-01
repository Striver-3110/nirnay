import {
  GatewayError,
  PaymentRequiredError,
  PermissionDeniedError,
  RateLimitError,
  streamChatCompletion,
} from "@lovable.dev/ai-gateway";
import { QuizQuestionsSchema, type QuizGenerationResult } from "@/lib/quiz-domain";

const MODEL = "google/gemini-3.8-flash" as const;
const FEEDS = [
  "https://www.thehindu.com/news/national/feeder/default.rss",
  "https://www.thehindu.com/business/Economy/feeder/default.rss",
  "https://www.thehindu.com/sci-tech/energy-and-environment/feeder/default.rss",
];

async function headlines(): Promise<Array<{ title: string; url: string }>> {
  const items: Array<{ title: string; url: string }> = [];
  for (const feed of FEEDS) {
    try {
      const xml = await (await fetch(feed)).text();
      for (const m of xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>/g)) {
        const title = (m[1] ?? "").trim();
        const url = (m[2] ?? "").trim();
        if (title && url.startsWith("https://")) items.push({ title, url });
        if (items.length >= 36) break;
      }
    } catch (e) {
      console.error("RSS fetch failed", feed, e);
    }
  }
  return items;
}

function extractJson(text: string): unknown {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end < start) throw new Error("No JSON array in model output");
  return JSON.parse(text.slice(start, end + 1));
}

function classify(error: unknown): string {
  if (error instanceof PaymentRequiredError) return "credit_or_policy";
  if (error instanceof PermissionDeniedError) return "provider_denied";
  if (error instanceof RateLimitError) return "rate_limit";
  if (error instanceof GatewayError && error.outcome === "unknown") return "unknown_outcome";
  return "transient";
}

export async function runDailyQuizGeneration(quizDate: string, opts: { manual: boolean }): Promise<QuizGenerationResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const existing = await supabaseAdmin.from("daily_quizzes").select("quiz_date").eq("quiz_date", quizDate).maybeSingle();
  if (existing.data) return { status: "ready", quiz: null, message: "Today's paper is ready.", pauseReason: null };

  const { data: claimed, error: claimError } = await supabaseAdmin.rpc("claim_daily_quiz_run", {
    _quiz_date: quizDate,
    _allow_paused_probe: !opts.manual,
    _allow_manual_provider_retry: opts.manual,
  });
  if (claimError) throw new Error(claimError.message);
  if (!claimed) {
    const job = await supabaseAdmin.from("daily_quiz_jobs").select("status,pause_reason").eq("quiz_date", quizDate).maybeSingle();
    if (job.data?.status === "paused") return { status: "paused", quiz: null, message: "Generation is paused. Practice set is available meanwhile.", pauseReason: job.data.pause_reason };
    return { status: "running", quiz: null, message: "Today's paper is already being prepared.", pauseReason: null };
  }

  try {
    const news = await headlines();
    const newsList = news.length ? news.map((n, i) => `${i + 1}. ${n.title} — ${n.url}`).join("\n") : "No headlines available; use static UPSC syllabus topics with official https sources.";
    const stream = await streamChatCompletion({
      model: MODEL,
      messages: [
        { role: "system", content: "You are a senior UPSC Civil Services Prelims paper setter. Return only JSON." },
        { role: "user", content: `Create exactly 10 UPSC Prelims-style MCQs for ${quizDate}, linked to these headlines where relevant:\n${newsList}\n\nRules: at least 5 statement-based questions ("Consider the following statements... How many/Which is/are correct?"), each with 4 options and exactly one correct. Mix GS1, GS2, GS3 and GS4. Explanations of 2–4 sentences covering why each statement is right or wrong. Output a JSON array of objects with keys: gs ("GS1"|"GS2"|"GS3"|"GS4"), subject, topic, question, options (4 strings), answer (0-3 index), explanation, source {title, url (https)}.` },
      ],
      response_format: { type: "json_object" },
    });
    let text = "";
    for await (const event of stream) {
      if ("choices" in event) for (const c of event.choices) text += c.delta.content ?? "";
    }
    let parsedRaw = extractJson(text.includes("[") ? text : `[${text}]`);
    if (!Array.isArray(parsedRaw) && parsedRaw && typeof parsedRaw === "object") parsedRaw = Object.values(parsedRaw)[0];
    const questions = QuizQuestionsSchema.parse(parsedRaw);
    const { error } = await supabaseAdmin.rpc("complete_daily_quiz_run", { _quiz_date: quizDate, _questions: questions, _model: MODEL });
    if (error) throw new Error(error.message);
    return { status: "ready", quiz: null, message: "Today's paper is ready.", pauseReason: null };
  } catch (error) {
    console.error("Daily quiz generation failed", error);
    const kind = classify(error);
    await supabaseAdmin.rpc("fail_daily_quiz_run", { _quiz_date: quizDate, _failure_kind: kind });
    return { status: "error", quiz: null, message: kind === "credit_or_policy" ? "AI credits are needed to generate today's paper." : "Couldn't prepare today's paper. Using the practice set.", pauseReason: kind };
  }
}
