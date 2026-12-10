import { GeneratedPaperSchema, type QuizGenerationResult } from "@/lib/quiz-domain";
import { researchNews } from "@/lib/news-research";
import { dailyPaperPrompt } from "@/lib/quiz-prompt";

export const DAILY_GENERATION_MODEL = "gemini-flash-lite-latest";
export const FALLBACK_GENERATION_MODEL = "gemini-flash-latest";
export const GENERATION_RETRY_DELAY_MS = 1000;
export const GENERATION_REQUEST_TIMEOUT_MS = 105_000;
const GATEWAY_URL = "https://connector-gateway.lovable.dev/udc_google_ai_studio_upsc_daily";

class GenerationError extends Error {
  constructor(message: string, public kind: string) { super(message); }
}

type ProviderResponse = { status: number; ok: boolean };

export async function requestWithFallback<T extends ProviderResponse>(
  request: (model: string) => Promise<T>,
  wait: (milliseconds: number) => Promise<void> = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
): Promise<{ model: string; response: T }> {
  let model = DAILY_GENERATION_MODEL;
  let response = await request(model);
  if (response.status === 503) {
    await wait(GENERATION_RETRY_DELAY_MS);
    response = await request(model);
    if (response.status === 503) {
      model = FALLBACK_GENERATION_MODEL;
      response = await request(model);
    }
  }
  return { model, response };
}

export async function runDailyQuizGeneration(quizDate: string, opts: { manual: boolean }): Promise<QuizGenerationResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const existing = await supabaseAdmin.from("daily_quizzes").select("quiz_date").eq("quiz_date", quizDate).maybeSingle();
  if (existing.error) throw new Error(existing.error.message);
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
    const gatewayKey = process.env["LOVABLE_API_KEY"];
    const connectionKey = process.env["UDC_GOOGLE_AI_STUDIO_UPSC_DAILY_API_KEY"];
    if (!gatewayKey || !connectionKey) throw new GenerationError("Google AI Studio is not connected.", "provider_denied");
    const news = await researchNews();
    if (news.length < 3) throw new GenerationError("Not enough recent source reporting; today's briefing was not fabricated.", "transient");
    const prompt = dailyPaperPrompt(quizDate, news);
    const generation = await requestWithFallback(async (model) => {
      const response = await fetch(`${GATEWAY_URL}/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": connectionKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", maxOutputTokens: 20000 },
        }),
        signal: AbortSignal.timeout(GENERATION_REQUEST_TIMEOUT_MS),
      });
      const details = response.ok ? "" : await response.text();
      if (!response.ok) console.error(`Google AI Studio failed [${response.status}] on ${model}: ${details}`);
      return { response, details };
    });
    const { response, details, model } = generation;
    if (!response.ok) {
      const kind = response.status === 429 ? "rate_limit" : response.status === 401 || response.status === 403 ? "provider_denied" : response.status === 402 ? "credit_or_policy" : "transient";
      throw new GenerationError(`Google AI Studio returned ${response.status}: ${details.slice(0, 1600)}`, kind);
    }
    const output = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> }; finishReason?: string }> };
    const candidate = output.candidates?.[0];
    if (candidate?.finishReason !== "STOP") throw new GenerationError("Gemini did not finish a complete paper.", "unknown_outcome");
    const text = candidate.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? "").join("") ?? "";
    const paper = GeneratedPaperSchema.parse(JSON.parse(text));
    const allowedUrls = new Set(news.map((item) => item.url));
    const sourceUrls = [...paper.questions.map((question) => question.source.url), ...paper.briefing.flatMap((item) => item.sources.map((source) => source.url))];
    if (sourceUrls.some((url) => !allowedUrls.has(url))) throw new GenerationError("Generated citations were not present in the research sources.", "transient");
    const { error } = await supabaseAdmin.rpc("complete_daily_quiz_run", { _quiz_date: quizDate, _questions: paper.questions, _briefing: paper.briefing, _model: model });
    if (error) throw new Error(error.message);
    return { status: "ready", quiz: null, message: "Today's paper is ready.", pauseReason: null };
  } catch (error) {
    console.error("Daily quiz generation failed", error);
    const kind = error instanceof GenerationError ? error.kind : "transient";
    await supabaseAdmin.rpc("fail_daily_quiz_run", { _quiz_date: quizDate, _failure_kind: kind });
    return { status: "error", quiz: null, message: error instanceof GenerationError ? error.message : "Couldn't validate or save today's paper. The practice set is still available.", pauseReason: kind };
  }
}
