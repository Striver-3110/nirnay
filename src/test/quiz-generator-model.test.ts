import { describe, expect, it } from "vitest";
import {
  DAILY_GENERATION_MODEL,
  FALLBACK_GENERATION_MODEL,
  GENERATION_RETRY_DELAY_MS,
  GENERATION_REQUEST_TIMEOUT_MS,
  requestWithFallback,
} from "@/lib/quiz-generator.server";

describe("daily generation model", () => {
  it("starts with Groq GPT-OSS 120B and only falls back to Qwen 3.8 27B", () => {
    expect(DAILY_GENERATION_MODEL).toBe("openai/gpt-oss-120b");
    expect(FALLBACK_GENERATION_MODEL).toBe("qwen/qwen3.8-27b");
  });

  it("retries one transient failure after one second, then tries the fallback once", async () => {
    const attemptedModels: string[] = [];
    const waitCalls: number[] = [];
    const statuses = [503, 503, 200];
    const result = await requestWithFallback(async (model) => {
      attemptedModels.push(model);
      const status = statuses.shift();
      if (status === undefined) throw new Error("Unexpected extra generation request");
      return { status, ok: status >= 200 && status < 300 };
    }, async (milliseconds) => { waitCalls.push(milliseconds); });

    expect(attemptedModels).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"]);
    expect(waitCalls).toEqual([1000]);
    expect(result.model).toBe("qwen/qwen3.8-27b");
    expect(GENERATION_RETRY_DELAY_MS).toBe(1000);
    expect(GENERATION_REQUEST_TIMEOUT_MS).toBe(45_000);
  });

  it("uses only GPT-OSS 120B when the first request succeeds", async () => {
    const attemptedModels: string[] = [];
    const result = await requestWithFallback(async (model) => {
      attemptedModels.push(model);
      return { status: 200, ok: true };
    }, async () => {});

    expect(attemptedModels).toEqual(["openai/gpt-oss-120b"]);
    expect(result.model).toBe("openai/gpt-oss-120b");
  });

  it("uses the fallback after a rate limit without retrying a permanent client error", async () => {
    const attemptedModels: string[] = [];
    const statuses = [429, 429, 200];
    const result = await requestWithFallback(async (model) => {
      attemptedModels.push(model);
      const status = statuses.shift();
      if (status === undefined) throw new Error("Unexpected extra generation request");
      return { status, ok: status >= 200 && status < 300 };
    }, async () => {});

    expect(attemptedModels).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"]);
    expect(result.model).toBe("qwen/qwen3.8-27b");
  });

  it("does not retry or fall back on a non-transient client error", async () => {
    const attemptedModels: string[] = [];
    const result = await requestWithFallback(async (model) => {
      attemptedModels.push(model);
      return { status: 400, ok: false };
    }, async () => {});

    expect(attemptedModels).toEqual(["openai/gpt-oss-120b"]);
    expect(result.model).toBe("openai/gpt-oss-120b");
  });
});