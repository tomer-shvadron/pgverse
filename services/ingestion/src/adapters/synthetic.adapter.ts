import type { RawArticle, SourceAdapter } from "./types.js";
import { createHash } from "crypto";

// Word pools for generating realistic-looking articles
const ADJECTIVES = [
  "Revolutionary", "Groundbreaking", "Critical", "Emerging", "Advanced",
  "Sustainable", "Innovative", "Disruptive", "Scalable", "Resilient",
  "Open-Source", "Cloud-Native", "Distributed", "Autonomous", "Quantum",
  "Neural", "Decentralized", "Real-Time", "Cross-Platform", "Zero-Trust",
];

const NOUNS = [
  "Framework", "Architecture", "Algorithm", "Protocol", "Platform",
  "Database", "Pipeline", "System", "Network", "Infrastructure",
  "Interface", "Engine", "Runtime", "Compiler", "Toolkit",
  "Observatory", "Benchmark", "Gateway", "Orchestrator", "Middleware",
];

const TOPICS = [
  "Artificial Intelligence", "Machine Learning", "Distributed Systems",
  "Cloud Computing", "Cybersecurity", "Blockchain", "Quantum Computing",
  "Edge Computing", "Data Engineering", "DevOps", "WebAssembly",
  "Functional Programming", "Type Systems", "Database Internals",
  "Operating Systems", "Computer Networks", "Cryptography",
  "Natural Language Processing", "Computer Vision", "Robotics",
  "Bioinformatics", "Climate Modeling", "Financial Technology",
  "Healthcare IT", "Space Technology", "Renewable Energy",
  "Materials Science", "Neuroscience", "Genomics", "Urban Planning",
];

const AUTHORS = [
  "Dr. Sarah Chen", "Marcus Rodriguez", "Aisha Patel", "Prof. James Liu",
  "Elena Kowalski", "Raj Gupta", "Maria Santos", "Dr. Oliver Weber",
  "Yuki Tanaka", "Fatima Al-Rashid", "Liam O'Brien", "Dr. Priya Sharma",
  "Alex Petrov", "Ingrid Johansson", "Carlos Mendez", "Dr. Wei Zhang",
  "Amara Okafor", "Pierre Dubois", "Hana Kim", "Dr. David Aronson",
];

const PARAGRAPH_TEMPLATES = [
  "Recent developments in {topic} have shown remarkable progress, particularly in the area of {adj} {noun} design. Researchers have demonstrated that by leveraging novel approaches to {topic2}, systems can achieve unprecedented levels of performance and reliability.",
  "The intersection of {topic} and {topic2} presents unique challenges for modern {noun} implementations. Industry experts argue that {adj} architectures are essential for addressing the scalability requirements of next-generation applications.",
  "A new study published this week examines the impact of {adj} {noun} systems on {topic} workflows. The findings suggest that organizations adopting these technologies see a {percent}% improvement in operational efficiency.",
  "Engineers at leading technology companies are rethinking their approach to {topic}, moving away from monolithic designs toward more {adj} {noun} patterns. This shift is driven by the growing need for {topic2} capabilities in production environments.",
  "The open-source community has rallied around a new {adj} {noun} project that aims to democratize access to {topic} tools. With over {stars} GitHub stars in its first month, the project has attracted contributions from developers across {count} countries.",
  "As {topic} continues to evolve, the demand for {adj} solutions that can handle {topic2} workloads has never been higher. Industry analysts predict this market will grow to ${billions} billion by 2030.",
  "Security researchers have identified a critical vulnerability in widely-used {noun} implementations that affects {topic} systems. The {adj} patch released yesterday addresses the issue by implementing a novel approach to {topic2} verification.",
  "A comprehensive benchmark of {adj} {noun} implementations reveals surprising performance differences across {topic} use cases. The study evaluated {count} different configurations under realistic {topic2} workloads.",
];

/**
 * Synthetic data generator — produces deterministic fake articles.
 * Uses a seeded approach so the same batch number always produces
 * the same articles (idempotent with deduplication).
 */
export class SyntheticAdapter implements SourceAdapter {
  readonly sourceId = "synthetic";
  readonly sourceName = "Synthetic Generator";
  readonly sourceType = "json_api" as const;

  async fetch(config: Record<string, unknown>): Promise<RawArticle[]> {
    const batchSize = (config["batchSize"] as number | undefined) ?? 50;
    // Use a timestamp-based batch ID so each invocation produces new articles
    const batchId = (config["batchId"] as number | undefined) ?? Date.now();

    const articles: RawArticle[] = [];

    for (let i = 0; i < batchSize; i++) {
      const seed = `synthetic-${batchId}-${i}`;
      const hash = createHash("sha256").update(seed).digest();

      const adjIdx = hash[0]! % ADJECTIVES.length;
      const nounIdx = hash[1]! % NOUNS.length;
      const topicIdx = hash[2]! % TOPICS.length;
      const topic2Idx = (hash[3]! + 1) % TOPICS.length; // different topic
      const authorIdx = hash[4]! % AUTHORS.length;
      const tagCount = (hash[5]! % 4) + 1;

      const adj = ADJECTIVES[adjIdx]!;
      const noun = NOUNS[nounIdx]!;
      const topic = TOPICS[topicIdx]!;
      const topic2 = TOPICS[topic2Idx]!;
      const author = AUTHORS[authorIdx]!;

      const title = `${adj} ${noun} for ${topic}: A New Approach`;

      // Generate 3-5 paragraphs
      const paragraphCount = (hash[6]! % 3) + 3;
      const paragraphs: string[] = [];
      for (let p = 0; p < paragraphCount; p++) {
        const templateIdx = (hash[7 + p]! ?? hash[0]!) % PARAGRAPH_TEMPLATES.length;
        const template = PARAGRAPH_TEMPLATES[templateIdx]!;
        paragraphs.push(
          template
            .replace(/{adj}/g, adj)
            .replace(/{noun}/g, noun)
            .replace(/{topic}/g, topic)
            .replace(/{topic2}/g, topic2)
            .replace(/{percent}/g, String(20 + (hash[10 + p]! ?? 50) % 60))
            .replace(/{stars}/g, String(1000 + (hash[11]! ?? 10) * 100))
            .replace(/{count}/g, String(10 + (hash[12]! ?? 5) * 3))
            .replace(/{billions}/g, String(5 + (hash[13]! ?? 2) * 3)),
        );
      }

      const content = paragraphs.join("\n\n");

      // Pick tags from topics
      const tags: string[] = [topic];
      for (let t = 1; t < tagCount; t++) {
        const tagTopicIdx = (hash[14 + t]! ?? hash[0]!) % TOPICS.length;
        const tag = TOPICS[tagTopicIdx]!;
        if (!tags.includes(tag)) tags.push(tag);
      }

      // Deterministic date in the last 30 days
      const daysAgo = hash[8]! % 30;
      const hoursAgo = hash[9]! % 24;
      const publishedAt = new Date(Date.now() - daysAgo * 86400000 - hoursAgo * 3600000);

      articles.push({
        externalId: seed,
        title,
        subtitle: `Exploring ${adj.toLowerCase()} approaches to ${topic.toLowerCase()} using modern ${noun.toLowerCase()} patterns`,
        author,
        content,
        url: `https://synthetic.pgverse.dev/articles/${seed}`,
        publishedAt,
        tags,
        imageUrl: null,
        sourceSpecific: {
          batchId,
          index: i,
          wordCount: content.split(/\s+/).length,
          generated: true,
        },
      });
    }

    return articles;
  }
}
