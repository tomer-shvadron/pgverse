-- pgverse: Apache AGE graph setup

-- Load AGE and set search path
LOAD 'age';
SET search_path = ag_catalog, "$user", public;

-- Create the article knowledge graph
SELECT create_graph('article_graph');

-- The graph will contain:
-- Nodes: Article, Author, Topic, Source
-- Edges: WROTE, TAGGED_WITH, SIMILAR_TO, FROM_SOURCE
--
-- All nodes and edges are created by the graph service at runtime
-- using MERGE (idempotent create-if-not-exists)

COMMENT ON TABLE ag_catalog.ag_graph IS 'Apache AGE graph catalog — article_graph stores article relationships';
