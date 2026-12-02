import type { Chunk } from "./chunker.js";
import type { ChunkingStrategy } from "./ChunkingStrategy.js";

export class FixedSizeChunker implements ChunkingStrategy {
  constructor(
    private readonly chunkSize = 1000,
    private readonly overlap = 200,
  ) {
    if (this.chunkSize <= 0) {
      throw new Error(`chunkSize (${this.chunkSize}) must be > 0`);
    }

    if (this.overlap < 0 || this.overlap >= this.chunkSize) {
      throw new Error(
        `chunkOverlap (${this.overlap}) must be >= 0 and < chunkSize (${this.chunkSize})`,
      );
    }
  }

  chunk(text: string): Chunk[] {
    const chunks: Chunk[] = [];

    let start = 0;
    let index = 0;

    while (start < text.length) {
      const end = Math.min(start + this.chunkSize, text.length);

      const content = text.slice(start, end);

      chunks.push({
        chunkIndex: index++,
        content,
        tokenCount: content.length, // we'll replace with real token counting later
      });

      start += this.chunkSize - this.overlap;
    }

    return chunks;
  }
}
