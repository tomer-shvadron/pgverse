import type { FastifyInstance } from "fastify";
import type postgres from "postgres";

declare module "fastify" {
  interface FastifyInstance {
    sql: postgres.Sql;
  }
}

export async function graphRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/graph/stats — Node and edge counts by type
  app.get("/graph/stats", async (_request, reply) => {
    const { sql } = app;

    await sql`LOAD 'age'`;
    await sql`SET search_path = ag_catalog, "$user", public`;

    // Count nodes by label
    const nodeStats = await sql.unsafe(`
      SELECT * FROM cypher('article_graph', $$
        MATCH (n)
        RETURN labels(n)[0] AS label, count(n) AS count
      $$) AS (label agtype, count agtype)
    `);

    // Count edges by type
    const edgeStats = await sql.unsafe(`
      SELECT * FROM cypher('article_graph', $$
        MATCH ()-[r]->()
        RETURN type(r) AS type, count(r) AS count
      $$) AS (type agtype, count agtype)
    `);

    return reply.send({
      nodes: nodeStats,
      edges: edgeStats,
    });
  });

  // GET /api/graph/neighbors/:id — Get neighbors of a node
  app.get<{ Params: { id: string } }>(
    "/graph/neighbors/:id",
    async (request, reply) => {
      const { id } = request.params;
      const { sql } = app;

      await sql`LOAD 'age'`;
      await sql`SET search_path = ag_catalog, "$user", public`;

      const neighbors = await sql.unsafe(`
        SELECT * FROM cypher('article_graph', $$
          MATCH (a {id: '${id}'})-[r]-(b)
          RETURN labels(b)[0] AS label, properties(b) AS props, type(r) AS rel_type
        $$) AS (label agtype, props agtype, rel_type agtype)
      `);

      return reply.send({ data: neighbors });
    },
  );
}
