import { FileStorage } from "../infrastructure/file-storage.js";
import { PrismaDocumentRepository } from "../infrastructure/prisma-document.repository.js";
import { DocumentQueueService } from "../infrastructure/document-queue.service.js";
import { PrismaRetrievalConfigRepository } from "../../retrieval-config/infrastructure/prisma-retrieval-config.repository.js";

type UploadDocumentInput = {
  title: string;
  description?: string;
  userId: string;
  file: {
    filename: string;
    mimetype: string;
    buffer: Buffer;
  };
};

export class UploadDocument {
  constructor(
    private readonly fileStorage: FileStorage,
    private readonly documentRepository: PrismaDocumentRepository,
    private readonly queueService: DocumentQueueService,
    private readonly retrievalConfigRepository: PrismaRetrievalConfigRepository,
  ) {}

  async execute(input: UploadDocumentInput) {
    const storagePath =
      process.env.SAVE_LOCAL_UPLOADS === "true"
        ? await this.fileStorage.save(input.file)
        : undefined;

    // Find existing retrieval config or create one with defaults.
    const retrievalConfig =
      await this.retrievalConfigRepository.findOrCreateByUserId(input.userId);

    const document = await this.documentRepository.create({
      title: input.title,
      ...(input.description !== undefined && {
        description: input.description,
      }),
      userId: input.userId,
      ...(storagePath !== undefined && { storagePath }),
      fileContent: new Uint8Array(input.file.buffer),
      mimeType: input.file.mimetype,
      retrievalConfigId: retrievalConfig.id,
    });

    await this.queueService.enqueue(document.id);

    return {
      documentId: document.id,
      status: document.status,
    };
  }
}
