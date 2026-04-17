import { createHash } from "node:crypto";

const EMBEDDING_DIM = 384;

/**
 * Generate a deterministic mock embedding vector from text.
 *
 * Uses SHA-256 hash as a seed to produce a 384-dimensional float array.
 * Same input always produces the same vector. Vectors for similar text
 * won't actually be similar (it's a hash, not a real model), but the
 * pgvector indexes and queries will work identically.
 *
 * For real embeddings, replace this with an API call to an embedding model.
 */
export function generateMockEmbedding(
  title: string,
  body: string,
): number[] {
  const text = `${title} ${body}`;
  const hash = createHash("sha256").update(text).digest();

  const embedding: number[] = [];
  for (let i = 0; i < EMBEDDING_DIM; i++) {
    // Use hash bytes cyclically to seed each dimension
    const byteIndex = i % hash.length;
    const byte = hash[byteIndex]!;
    // Combine with dimension index for variety
    const combined = (byte + i * 37) % 256;
    // Normalize to [-1, 1] range
    embedding.push((combined / 128) - 1);
  }

  // L2-normalize the vector (unit length) for cosine similarity
  const magnitude = Math.sqrt(
    embedding.reduce((sum, val) => sum + val * val, 0),
  );

  return embedding.map((val) => val / magnitude);
}
