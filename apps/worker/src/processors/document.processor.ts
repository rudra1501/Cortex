import { readFile } from "node:fs/promises";

import { PrismaDocumentRepository } from "../infrastructure/prisma-document.repository.js";
import { getParser } from "../parsers/parser.factory.js";
import { FixedSizeChunker } from "../chunking/fixed-size.chunker.js";
import {
  PrismaChunkRepository,
  type ChunkWithEmbeddingInput,
} from "../infrastructure/prisma-chunk.repository.js";
import { getEmbeddingStrategy } from "../embeddings/embedding.strategy.factory.js";
import type { DocumentParser } from "../parsers/parser.js";
import type { EmbeddingStrategy } from "../embeddings/EmbeddingStrategy.js";

export type DocumentProcessorDeps = {
  repository?: Pick<PrismaDocumentRepository, "findById" | "update">;
  chunkRepository?: Pick<PrismaChunkRepository, "replaceChunksAndMarkReady">;
  readFileFn?: (path: string) => Promise<Buffer>;
  getParserFn?: (mimeType: string) => DocumentParser;
  getEmbeddingStrategyFn?: (strategy: string) => EmbeddingStrategy;
};

export class DocumentProcessor {
  private readonly repository: Pick<
    PrismaDocumentRepository,
    "findById" | "update"
  >;
  private readonly chunkRepository: Pick<
    PrismaChunkRepository,
    "replaceChunksAndMarkReady"
  >;
  private readonly readFileFn: (path: string) => Promise<Buffer>;
  private readonly getParserFn: (mimeType: string) => DocumentParser;
  private readonly getEmbeddingStrategyFn: (
    strategy: string,
  ) => EmbeddingStrategy;

  constructor(deps: DocumentProcessorDeps = {}) {
    this.repository = deps.repository ?? new PrismaDocumentRepository();
    this.chunkRepository = deps.chunkRepository ?? new PrismaChunkRepository();
    this.readFileFn = deps.readFileFn ?? ((path) => readFile(path));
    this.getParserFn = deps.getParserFn ?? getParser;
    this.getEmbeddingStrategyFn =
      deps.getEmbeddingStrategyFn ?? getEmbeddingStrategy;
  }

  async process(documentId: string) {
    const document = await this.repository.findById(documentId);

    if (!document) {
      throw new Error("Document not found");
    }

    try {
      await this.repository.update(document.id, {
        status: "PROCESSING",
        processingStartedAt: new Date(),
        errorMessage: null,
      });

      let buffer: Buffer;
      if (document.file?.content) {
        buffer = Buffer.from(document.file.content);
      } else if (document.storagePath) {
        buffer = await this.readFileFn(document.storagePath);
      } else {
        throw new Error("Document has no stored file content or path");
      }

      const parser = this.getParserFn(document.mimeType);
      console.log("parser document type:", parser);

      const rawText = await parser.parse(buffer);

      const retrievalConfig = document.retrievalConfig;

      if (!retrievalConfig) {
        throw new Error("Document does not have a retrieval configuration");
      }

      const embeddingStrategy = this.getEmbeddingStrategyFn(
        retrievalConfig.embeddingStrategy,
      );
      console.log("Retrieval config:", {
        chunkSize: retrievalConfig.chunkSize,
        chunkOverlap: retrievalConfig.chunkOverlap,
        embeddingStrategy: retrievalConfig.embeddingStrategy,
      });

      const chunker = new FixedSizeChunker(
        retrievalConfig.chunkSize,
        retrievalConfig.chunkOverlap,
      );

      const chunks = chunker.chunk(rawText);
      console.log("Chunking config:", {
        chunkSize: retrievalConfig.chunkSize,
        chunkOverlap: retrievalConfig.chunkOverlap,
        totalChunks: chunks.length,
      });

      console.log(
        "Chunk sizes:",
        chunks.map((chunk) => chunk.content.length),
      );

      // Generate all embeddings before touching DB chunks so a mid-flight API
      // failure never leaves partial chunks or destroys previously indexed ones.
      const chunksWithEmbeddings: ChunkWithEmbeddingInput[] = [];
      for (const chunk of chunks) {
        const embedding = await embeddingStrategy.generateEmbedding(
          chunk.content,
        );
        chunksWithEmbeddings.push({
          ...chunk,
          embedding,
        });
      }

      await this.chunkRepository.replaceChunksAndMarkReady(
        document.id,
        chunksWithEmbeddings,
        rawText,
        new Date(),
      );
    } catch (error) {
      console.error("Document processing failed");
      console.error(error);

      await this.repository.update(document.id, {
        status: "FAILED",
        errorMessage: error instanceof Error ? error.message : "Unknown error",
      });

      throw error;
    }
  }
}
