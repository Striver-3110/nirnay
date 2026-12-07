import { describe, expect, it } from "vitest";
import { NEWS_FEEDS, parseNewsFeed } from "@/lib/news-research";

describe("daily news sources", () => {
  it("includes The Hindu, Indian Express and PIB", () => {
    expect([...new Set(NEWS_FEEDS.map((feed) => feed.publisher))]).toEqual(["The Hindu", "Indian Express", "PIB"]);
  });
  it("reads excerpts and excludes stale stories", () => {
    const rss = `<rss><channel><item><title><![CDATA[Recent & relevant]]></title><link>https://pib.gov.in/current</link><description><![CDATA[<p>New policy details.</p>]]></description><pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate></item><item><title>Old news</title><link>https://pib.gov.in/old</link><pubDate>Mon, 01 Dec 2025 08:00:00 GMT</pubDate></item></channel></rss>`;
    expect(parseNewsFeed(rss, "PIB", new Date("2026-12-07T13:00:00Z"))).toEqual([{ publisher: "PIB", title: "Recent & relevant", url: "https://pib.gov.in/current", excerpt: "New policy details.", publishedAt: "Mon, 07 Dec 2026 08:00:00 GMT" }]);
  });
});