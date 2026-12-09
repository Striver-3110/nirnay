import { describe, expect, it } from "vitest";
import { DAILY_GENERATION_MODEL } from "@/lib/quiz-generator.server";

describe("daily generation model", () => {
  it("uses latest Gemini Flash without a paid Pro fallback", () => {
    expect(DAILY_GENERATION_MODEL).toBe("gemini-flash-latest");
  });
});