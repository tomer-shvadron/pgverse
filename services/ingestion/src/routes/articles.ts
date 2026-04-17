import type { FastifyInstance } from "fastify";
import type postgres from "postgres";

declare module "fastify" {
  interface FastifyInstance {
    sql: postgres.Sql;
  }
}

export async function articleRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/articles — Paginated list with filters
  app.get<{
    Querystring: {
      page?: string;
      pageSize?: string;
      source?: string;
      status?: string;
      tag?: string;
      search?: string;
      searchMode?: "fts" | "fuzzy" | "vector";
    };
  }>("/articles", async (request, reply) => {
    const {
      page: pageStr = "1",
      pageSize: pageSizeStr = "20",
      source,
      status,
      tag,
      search,
      searchMode = "fts",
    } = request.query;

    const page = Math.max(1, Number(pageStr));
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeStr)));
    const offset = (page - 1) * pageSize;
    const { sql } = app;

    // Build dynamic query
    const conditions: postgres.PendingQuery<postgres.Row[]>[] = [];
    if (source) conditions.push(sql`a.source_id = ${source}`);
    if (status) conditions.push(sql`a.processing_status = ${status}`);
    if (tag) conditions.push(sql`${tag} = ANY(a.tags)`);

    // Search support
    let searchJoin = sql``;
    let searchSelect = sql``;
    let searchOrder = sql`a.ingested_at DESC`;

    if (search) {
      switch (searchMode) {
        case "fts":
          searchJoin = sql`INNER JOIN enrichment.article_search s ON s.article_id = a.id`;
          conditions.push(
            sql`s.fts_vector @@ plainto_tsquery('english', ${search})`,
          );
          searchSelect = sql`, ts_rank(s.fts_vector, plainto_tsquery('english', ${search})) AS rank`;
          searchOrder = sql`rank DESC`;
          break;
        case "fuzzy":
          searchJoin = sql`INNER JOIN enrichment.article_search s ON s.article_id = a.id`;
          conditions.push(sql`similarity(s.content, ${search}) > 0.1`);
          searchSelect = sql`, similarity(s.content, ${search}) AS rank`;
          searchOrder = sql`rank DESC`;
          break;
        case "vector":
          // Vector search requires a query embedding — for now, skip if not enriched
          searchJoin = sql`INNER JOIN enrichment.article_embeddings e ON e.article_id = a.id`;
          searchSelect = sql`, 0 AS rank`;
          searchOrder = sql`a.ingested_at DESC`;
          break;
      }
    }

    const whereClause =
      conditions.length > 0
        ? sql`WHERE ${conditions.reduce((acc, cond, i) => (i === 0 ? cond : sql`${acc} AND ${cond}`))}`
        : sql``;

    // Count total
    const countResult = await sql`
      SELECT COUNT(*) AS total
      FROM ingestion.articles a
      ${searchJoin}
      ${whereClause}
    `;
    const total = Number(countResult[0]!.total);

    // Fetch page
    const rows = await sql`
      SELECT
        a.id, a.external_id, a.source_id, a.title, a.subtitle,
        a.body, a.author, a.url, a.image_url, a.tags,
        a.published_at, a.ingested_at, a.processing_status,
        a.raw_data
        ${searchSelect}
      FROM ingestion.articles a
      ${searchJoin}
      ${whereClause}
      ORDER BY ${searchOrder}
      LIMIT ${pageSize}
      OFFSET ${offset}
    `;

    return reply.send({
      data: rows,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    });
  });

  // GET /api/articles/:id — Single article with all metadata
  app.get<{ Params: { id: string } }>("/articles/:id", async (request, reply) => {
    const { id } = request.params;
    const { sql } = app;

    const rows = await sql`
      SELECT
        a.*,
        s.fts_vector IS NOT NULL AS has_fts,
        e.embedding IS NOT NULL AS has_embedding
      FROM ingestion.articles a
      LEFT JOIN enrichment.article_search s ON s.article_id = a.id
      LEFT JOIN enrichment.article_embeddings e ON e.article_id = a.id
      WHERE a.id = ${id}
    `;

    if (rows.length === 0) {
      return reply.status(404).send({ error: "Article not found" });
    }

    return reply.send(rows[0]);
  });

  // GET /api/sources — List all sources with stats
  app.get("/sources", async (_request, reply) => {
    const { sql } = app;

    const rows = await sql`
      SELECT
        s.*,
        COUNT(a.id) AS total_articles,
        COUNT(a.id) FILTER (WHERE a.ingested_at > now() - interval '1 hour') AS articles_last_hour
      FROM ingestion.sources s
      LEFT JOIN ingestion.articles a ON a.source_id = s.id
      GROUP BY s.id
      ORDER BY s.name
    `;

    return reply.send({ data: rows });
  });
}
