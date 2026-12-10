import { describe, expect, it } from "vitest";
import {
  DAILY_GENERATION_MODEL,
  FALLBACK_GENERATION_MODEL,
  GENERATION_RETRY_DELAY_MS,
  GENERATION_REQUEST_TIMEOUT_MS,
  requestWithFallback,
} from "@/lib/quiz-generator.server";

describe("daily generation model", () => {
  it("starts with free Flash Lite and only falls back to latest Flash", () => {
    expect(DAILY_GENERATION_MODEL).toBe("gemini-flash-lite-latest");
    expect(FALLBACK_GENERATION_MODEL).toBe("gemini-flash-latest");
  });

  it("retries one 503 after one second, then falls back without using Pro", async () => {
    const attemptedModels: string[] = [];
    const waitCalls: number[] = [];
    const statuses = [503, 503, 200];
    const result = await requestWithFallback(async (model) => {
      attemptedModels.push(model);
      const status = statuses.shift();
      if (status === undefined) throw new Error("Unexpected extra generation request");
      return { status, ok: status >= 200 && status < 300 };
    }, async (milliseconds) => { waitCalls.push(milliseconds); });

    expect(attemptedModels).toEqual(["gemini-flash-lite-latest", "gemini-flash-lite-latest", "gemini-flash-latest"]);
    expect(waitCalls).toEqual([1000]);
    expect(result.model).toBe("gemini-flash-latest");
    expect(GENERATION_RETRY_DELAY_MS).toBe(1000);
    expect(GENERATION_REQUEST_TIMEOUT_MS).toBe(105_000);
  });

  it("uses only Flash Lite when the first request succeeds", async () => {
    const attemptedModels: string[] = [];
    const result = await requestWithFallback(async (model) => {
      attemptedModels.push(model);
      return { status: 200, ok: true };
    }, async () => {});

    expect(attemptedModels).toEqual(["gemini-flash-lite-latest"]);
    expect(result.model).toBe("gemini-flash-lite-latest");
  });
});