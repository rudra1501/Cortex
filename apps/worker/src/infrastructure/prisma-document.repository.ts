import { prisma } from "./prisma.js";

export class PrismaDocumentRepository {
  async findById(id: string) {
    return prisma.document.findUnique({
      where: {
        id,
      },
      include: {
        retrievalConfig: true,
        file: true,
      },
    });
  }

  async update(
    id: string,
    data: {
      status?: "PROCESSING" | "READY" | "FAILED";
      rawText?: string;
      processingStartedAt?: Date;
      processedAt?: Date;
      errorMessage?: string | null;
    },
  ) {
    return prisma.document.update({
      where: {
        id,
      },
      data,
    });
  }
}