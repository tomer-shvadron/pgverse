import type { RawArticle, SourceAdapter } from "./types.js";

interface WikiRecentChange {
  type: string;
  ns: number;
  title: string;
  pageid: number;
  revid: number;
  old_revid: number;
  user: string;
  timestamp: string;
  comment: string;
}

interface WikiRecentChangesResponse {
  query: {
    recentchanges: WikiRecentChange[];
  };
}

interface WikiRandomPage {
  id: number;
  ns: number;
  title: string;
}

interface WikiRandomResponse {
  query: {
    random: WikiRandomPage[];
  };
}

interface WikiExtractResponse {
  query: {
    pages: Record<
      string,
      {
        pageid: number;
        title: string;
        extract?: string;
        categories?: Array<{ title: string }>;
      }
    >;
  };
}

const WIKI_API = "https://en.wikipedia.org/w/api.php";

/**
 * Wikipedia Recent Changes adapter.
 * Fetches the latest edits to article pages — hundreds per minute.
 */
export class WikiRecentChangesAdapter implements SourceAdapter {
  readonly sourceId = "wikipedia_recent";
  readonly sourceName = "Wikipedia Recent Changes";
  readonly sourceType = "json_api" as const;

  async fetch(config: Record<string, unknown>): Promise<RawArticle[]> {
    const limit = (config["limit"] as number | undefined) ?? 50;

    const params = new URLSearchParams({
      action: "query",
      list: "recentchanges",
      rcnamespace: "0", // article namespace only
      rctype: "edit|new",
      rclimit: String(limit),
      rcprop: "title|ids|user|timestamp|comment",
      format: "json",
      origin: "*",
    });

    const res = await fetch(`${WIKI_API}?${params}`);
    if (!res.ok) throw new Error(`Wikipedia API error: ${res.status}`);

    const data = (await res.json()) as WikiRecentChangesResponse;
    const changes = data.query.recentchanges;

    // Fetch extracts for unique pages (batch of up to 20 at a time — API limit)
    const uniquePages = [...new Map(changes.map((c) => [c.pageid, c])).values()];
    const extracts = await this.fetchExtracts(uniquePages.map((p) => p.pageid));

    return changes.map((change) => {
      const extract = extracts.get(change.pageid);
      return {
        externalId: `rc-${change.revid}`,
        title: change.title,
        subtitle: change.comment || null,
        author: change.user,
        content: extract?.text ?? change.comment ?? change.title,
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(change.title.replace(/ /g, "_"))}`,
        publishedAt: new Date(change.timestamp),
        tags: extract?.categories ?? ["wikipedia", "recent-change"],
        imageUrl: null,
        sourceSpecific: {
          revid: change.revid,
          oldRevid: change.old_revid,
          pageid: change.pageid,
          type: change.type,
        },
      };
    });
  }

  private async fetchExtracts(
    pageIds: number[],
  ): Promise<Map<number, { text: string; categories: string[] }>> {
    const result = new Map<number, { text: string; categories: string[] }>();
    // Wikipedia API allows max 50 page IDs per request
    const chunks: number[][] = [];
    for (let i = 0; i < pageIds.length; i += 50) {
      chunks.push(pageIds.slice(i, i + 50));
    }

    // Fetch all chunks in parallel instead of sequentially
    const chunkResults = await Promise.allSettled(
      chunks.map(async (chunk) => {
        const params = new URLSearchParams({
          action: "query",
          pageids: chunk.join("|"),
          prop: "extracts|categories",
          exintro: "1",
          explaintext: "1",
          exlimit: String(chunk.length),
          cllimit: "5",
          format: "json",
          origin: "*",
        });

        const res = await fetch(`${WIKI_API}?${params}`);
        if (!res.ok) return null;

        return (await res.json()) as WikiExtractResponse;
      }),
    );

    for (const settledResult of chunkResults) {
      if (settledResult.status !== "fulfilled" || !settledResult.value) continue;
      const data = settledResult.value;
      for (const [pid, page] of Object.entries(data.query.pages)) {
        result.set(Number(pid), {
          text: page.extract ?? page.title,
          categories: (page.categories ?? []).map((c) => c.title.replace("Category:", "")),
        });
      }
    }

    return result;
  }
}

/**
 * Wikipedia Random Articles adapter.
 * Fetches random article summaries — always produces unique content.
 */
export class WikiRandomAdapter implements SourceAdapter {
  readonly sourceId = "wikipedia_random";
  readonly sourceName = "Wikipedia Random Articles";
  readonly sourceType = "json_api" as const;

  async fetch(config: Record<string, unknown>): Promise<RawArticle[]> {
    const limit = (config["limit"] as number | undefined) ?? 20;

    // Get random page IDs
    const randomParams = new URLSearchParams({
      action: "query",
      list: "random",
      rnnamespace: "0",
      rnlimit: String(limit),
      format: "json",
      origin: "*",
    });

    const randomRes = await fetch(`${WIKI_API}?${randomParams}`);
    if (!randomRes.ok) throw new Error(`Wikipedia random API error: ${randomRes.status}`);

    const randomData = (await randomRes.json()) as WikiRandomResponse;
    const pages = randomData.query.random;

    // Fetch extracts for all pages
    const pageIds = pages.map((p) => p.id);
    const extractParams = new URLSearchParams({
      action: "query",
      pageids: pageIds.join("|"),
      prop: "extracts|categories|info",
      exintro: "1",
      explaintext: "1",
      exlimit: String(pageIds.length),
      cllimit: "5",
      inprop: "url",
      format: "json",
      origin: "*",
    });

    const extractRes = await fetch(`${WIKI_API}?${extractParams}`);
    if (!extractRes.ok) throw new Error(`Wikipedia extract API error: ${extractRes.status}`);

    const extractData = (await extractRes.json()) as WikiExtractResponse;

    return pages.map((page) => {
      const pageData = extractData.query.pages[String(page.id)];
      const extract = pageData?.extract ?? page.title;
      const categories = (pageData?.categories ?? []).map((c) => c.title.replace("Category:", ""));

      return {
        externalId: `wiki-${page.id}`,
        title: page.title,
        subtitle: extract.slice(0, 200) || null,
        author: null,
        content: extract,
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`,
        publishedAt: new Date(),
        tags: categories.length > 0 ? categories : ["wikipedia", "random"],
        imageUrl: null,
        sourceSpecific: {
          pageid: page.id,
          namespace: page.ns,
        },
      };
    });
  }
}
