import { prisma } from "./prisma.js";

export type ChunkWithEmbeddingInput = {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  embedding: number[];
};

export class PrismaChunkRepository {
  async createMany(
    documentId: string,
    chunks: {
      chunkIndex: number;
      content: string;
      tokenCount: number;
    }[],
  ) {
    const createdChunks = [];

    for (const chunk of chunks) {
      const created = await prisma.chunk.create({
        data: {
          documentId,
          chunkIndex: chunk.chunkIndex,
          content: chunk.content,
          tokenCount: chunk.tokenCount,
          chunkingStrategy: "fixed-size",
        },
      });

      createdChunks.push(created);
    }

    return createdChunks;
  }

  async updateEmbedding(chunkId: string, embedding: number[]) {
    const vector = `[${embedding.join(",")}]`;

    await prisma.$executeRaw`
      UPDATE "Chunk"
      SET "embedding" = ${vector}::vector
      WHERE "id" = ${chunkId}
    `;
  }

  async replaceChunksAndMarkReady(
    documentId: string,
    chunks: ChunkWithEmbeddingInput[],
    rawText: string,
    processedAt: Date,
  ) {
    await prisma.$transaction(
      async (tx) => {
        await tx.chunk.deleteMany({
          where: { documentId },
        });

        for (const chunk of chunks) {
          const created = await tx.chunk.create({
            data: {
              documentId,
              chunkIndex: chunk.chunkIndex,
              content: chunk.content,
              tokenCount: chunk.tokenCount,
              chunkingStrategy: "fixed-size",
            },
          });

          const vector = `[${chunk.embedding.join(",")}]`;

          await tx.$executeRaw`
            UPDATE "Chunk"
            SET "embedding" = ${vector}::vector
            WHERE "id" = ${created.id}
          `;
        }

        await tx.document.update({
          where: { id: documentId },
          data: {
            rawText,
            status: "READY",
            processedAt,
          },
        });
      },
      { timeout: 30_000 },
    );
  }
}
