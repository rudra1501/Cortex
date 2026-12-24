export type User = {
  id: string;
  email: string;
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
};

export type AuthResponse = AuthTokens & {
  user: User;
};

export type DocumentStatus = "PENDING" | "PROCESSING" | "READY" | "FAILED";

export type DocumentItem = {
  id: string;
  title: string;
  description: string | null;
  status: DocumentStatus;
  mimeType?: string;
  errorMessage?: string | null;
  processedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type UploadDocumentResponse = {
  documentId: string;
  status: DocumentStatus;
};

export type DocumentStatusResponse = {
  documentId: string;
  status: DocumentStatus;
};

export type ChatSession = {
  id: string;
  title: string | null;
  userId: string;
  createdAt: string;
  updatedAt: string;
};

export type MessageRole = "USER" | "ASSISTANT";

export type ContextSource = {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  content: string;
  similarity: number;
};

export type ChatMessage = {
  id: string;
  sessionId: string;
  role: MessageRole;
  content: string;
  createdAt: string;
  sources?: ContextSource[];
};

export type ChatStreamEvent =
  | { type: "title"; sessionId: string; title: string }
  | { type: "sources"; sources: ContextSource[] }
  | { type: "delta"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };

export type RetrievalStrategy = "VECTOR" | "FTS" | "HYBRID";

export type EmbeddingStrategy = "GEMINI";

export type RetrievalConfig = {
  id: string;
  userId: string;
  chunkSize: number;
  chunkOverlap: number;
  topK: number;
  similarityThreshold: number;
  embeddingStrategy: EmbeddingStrategy;
  retrievalStrategy: RetrievalStrategy;
  enableReranking: boolean;
  rerankCandidateK: number;
  createdAt: string;
  updatedAt: string;
};

export type UpdateRetrievalConfigPayload = {
  chunkSize?: number;
  chunkOverlap?: number;
  topK?: number;
  similarityThreshold?: number;
  retrievalStrategy?: RetrievalStrategy;
  embeddingStrategy?: EmbeddingStrategy;
  enableReranking?: boolean;
  rerankCandidateK?: number;
};
