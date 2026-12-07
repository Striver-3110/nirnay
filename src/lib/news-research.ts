import { XMLParser } from "fast-xml-parser";

export const NEWS_FEEDS = [
  { publisher: "The Hindu", url: "https://www.thehindu.com/news/national/feeder/default.rss" },
  { publisher: "The Hindu", url: "https://www.thehindu.com/business/Economy/feeder/default.rss" },
  { publisher: "The Hindu", url: "https://www.thehindu.com/sci-tech/energy-and-environment/feeder/default.rss" },
  { publisher: "Indian Express", url: "https://indianexpress.com/section/india/feed/" },
  { publisher: "Indian Express", url: "https://indianexpress.com/section/explained/feed/" },
  { publisher: "PIB", url: "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3" },
] as const;

export type NewsItem = { publisher: string; title: string; url: string; excerpt: string; publishedAt: string };
const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: false });
function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "";
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

export function parseNewsFeed(xml: string, publisher: string, now = new Date()): NewsItem[] {
  const rss = record(record(parser.parse(xml))["rss"]);
  const items = record(rss["channel"])["item"];
  return (Array.isArray(items) ? items : items ? [items] : []).flatMap((raw) => {
    const item = record(raw);
    const title = text(item["title"]);
    const url = text(item["link"]);
    const publishedAt = text(item["pubDate"]);
    const date = new Date(publishedAt).getTime();
    // Exclude stale or future-dated stories, but tolerate feeds without dates.
    if (Number.isFinite(date) && (date < now.getTime() - 3 * 86400000 || date > now.getTime() + 3600000)) return [];
    if (!title || !url.startsWith("https://")) return [];
    return [{ publisher, title, url, publishedAt, excerpt: text(item["description"] || item["content:encoded"]).slice(0, 1600) }];
  });
}

export async function researchNews(): Promise<NewsItem[]> {
  const collected: NewsItem[] = [];
  // Two requests at a time leave room for database and provider calls on Workers.
  for (let index = 0; index < NEWS_FEEDS.length; index += 2) {
    const batch = await Promise.all(NEWS_FEEDS.slice(index, index + 2).map(async (feed) => {
      try {
        const response = await fetch(feed.url, { signal: AbortSignal.timeout(12000) });
        if (!response.ok) throw new Error(`RSS HTTP ${response.status}`);
        return parseNewsFeed(await response.text(), feed.publisher).slice(0, 6);
      } catch (error) {
        console.error("News feed unavailable", feed.publisher, feed.url, error);
        return [];
      }
    }));
    collected.push(...batch.flat());
  }
  const unique = new Map(collected.map((item) => [item.url, item]));
  return [...unique.values()];
}