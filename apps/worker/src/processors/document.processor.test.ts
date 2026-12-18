import { test } from "node:test";
import assert from "node:assert/strict";

import { DocumentProcessor } from "./document.processor.ts";
import type { ChunkWithEmbeddingInput } from "../infrastructure/prisma-chunk.repository.ts";

function fakeDocument(overrides: Record<string, unknown> = {}) {
  return {
    id: "doc-1",
    title: "Test Doc",
    description: null,
    status: "PENDING",
    userId: "user-1",
    storagePath: "/tmp/test.md",
    mimeType: "text/markdown",
    rawText: null,
    processingStartedAt: null,
    processedAt: null,
    errorMessage: null,
    retrievalConfigId: "cfg-1",
    createdAt: new Date(),
    updatedAt: new Date(),
    retrievalConfig: {
      id: "cfg-1",
      userId: "user-1",
      chunkSize: 10,
      chunkOverlap: 2,
      topK: 5,
      similarityThreshold: 0.75,
      embeddingStrategy: "GEMINI",
      retrievalStrategy: "VECTOR",
      enableReranking: false,
      rerankCandidateK: 20,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    ...overrides,
  };
}

test("DP-1: successfully chunks, embeds, and atomically replaces chunks as READY", async () => {
  const statusUpdates: Array<Record<string, unknown>> = [];
  const replacedCalls: Array<{
    documentId: string;
    chunks: ChunkWithEmbeddingInput[];
    rawText: string;
  }> = [];

  const processor = new DocumentProcessor({
    repository: {
      async findById() {
        return fakeDocument() as never;
      },
      async update(_id, data) {
        statusUpdates.push(data);
        return fakeDocument(data) as never;
      },
    },
    chunkRepository: {
      async replaceChunksAndMarkReady(documentId, chunks, rawText) {
        replacedCalls.push({ documentId, chunks, rawText });
      },
    },
    readFileFn: async () => Buffer.from("Hello Cortex RAG!", "utf-8"),
    getEmbeddingStrategyFn: () => ({
      async generateEmbedding(text) {
        return [text.length, 0.5, 0.25];
      },
    }),
  });

  await processor.process("doc-1");

  assert.equal(statusUpdates.length, 1);
  assert.equal(statusUpdates[0]?.status, "PROCESSING");
  assert.equal(statusUpdates[0]?.errorMessage, null);

  assert.equal(replacedCalls.length, 1);
  assert.equal(replacedCalls[0]?.documentId, "doc-1");
  assert.equal(replacedCalls[0]?.rawText, "Hello Cortex RAG!");
  assert.deepEqual(
    replacedCalls[0]?.chunks.map((c) => c.content),
    ["Hello Cort", "rtex RAG!", "!"],
  );
});

test("DP-2: mid-flight embedding failure leaves DB chunks untouched and marks document FAILED", async () => {
  const statusUpdates: Array<Record<string, unknown>> = [];
  let replaceCalled = false;
  let embedCalls = 0;

  const processor = new DocumentProcessor({
    repository: {
      async findById() {
        return fakeDocument() as never;
      },
      async update(_id, data) {
        statusUpdates.push(data);
        return fakeDocument(data) as never;
      },
    },
    chunkRepository: {
      async replaceChunksAndMarkReady() {
        replaceCalled = true;
      },
    },
    readFileFn: async () => Buffer.from("Hello Cortex RAG!", "utf-8"),
    getEmbeddingStrategyFn: () => ({
      async generateEmbedding() {
        embedCalls += 1;
        if (embedCalls === 2) {
          throw new Error("Gemini quota exceeded");
        }
        return [0.1, 0.2, 0.3];
      },
    }),
  });

  await assert.rejects(() => processor.process("doc-1"), /Gemini quota exceeded/);

  assert.equal(replaceCalled, false, "old or partial chunks must not be touched on failure");
  assert.equal(statusUpdates.length, 2);
  assert.equal(statusUpdates[0]?.status, "PROCESSING");
  assert.equal(statusUpdates[1]?.status, "FAILED");
  assert.equal(statusUpdates[1]?.errorMessage, "Gemini quota exceeded");
});

test("DP-3: invalid chunking config marks document FAILED instead of hanging", async () => {
  const statusUpdates: Array<Record<string, unknown>> = [];

  const processor = new DocumentProcessor({
    repository: {
      async findById() {
        return fakeDocument({
          retrievalConfig: {
            ...fakeDocument().retrievalConfig,
            chunkSize: 100,
            chunkOverlap: 100,
          },
        }) as never;
      },
      async update(_id, data) {
        statusUpdates.push(data);
        return fakeDocument(data) as never;
      },
    },
    chunkRepository: {
      async replaceChunksAndMarkReady() {
        throw new Error("should not be called");
      },
    },
    readFileFn: async () => Buffer.from("Hello Cortex RAG!", "utf-8"),
    getEmbeddingStrategyFn: () => ({
      async generateEmbedding() {
        return [0.1, 0.2, 0.3];
      },
    }),
  });

  await assert.rejects(
    () => processor.process("doc-1"),
    /chunkOverlap \(100\) must be >= 0 and < chunkSize \(100\)/,
  );

  assert.equal(statusUpdates.length, 2);
  assert.equal(statusUpdates[1]?.status, "FAILED");
});

test("DP-4: reads stored database file bytes without touching local disk", async () => {
  const replacedCalls: Array<{
    documentId: string;
    chunks: ChunkWithEmbeddingInput[];
    rawText: string;
  }> = [];
  let readFileCalled = false;

  const processor = new DocumentProcessor({
    repository: {
      async findById() {
        return fakeDocument({
          storagePath: null,
          file: {
            id: "file-1",
            documentId: "doc-1",
            content: Buffer.from("Stored in Postgres!", "utf-8"),
            createdAt: new Date(),
          },
        }) as never;
      },
      async update(_id, data) {
        return fakeDocument(data) as never;
      },
    },
    chunkRepository: {
      async replaceChunksAndMarkReady(documentId, chunks, rawText) {
        replacedCalls.push({ documentId, chunks, rawText });
      },
    },
    readFileFn: async () => {
      readFileCalled = true;
      throw new Error("readFileFn should not be called when file.content exists");
    },
    getEmbeddingStrategyFn: () => ({
      async generateEmbedding(text) {
        return [text.length, 0.5, 0.25];
      },
    }),
  });

  await processor.process("doc-1");

  assert.equal(readFileCalled, false);
  assert.equal(replacedCalls.length, 1);
  assert.equal(replacedCalls[0]?.rawText, "Stored in Postgres!");
});
