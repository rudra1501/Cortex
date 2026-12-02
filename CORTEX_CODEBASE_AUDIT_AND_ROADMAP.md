# Cortex — Current Codebase Audit & Implementation Roadmap

**Document Type:** Senior Backend Engineering Audit & Strategic Roadmap  
**Target Project:** Cortex (Practical RAG Backend)  
**Date of Audit:** November 2026  
**Auditor:** Senior Backend Engineer  
**Audit Scope:** Read-only inspection of repository structure, Prisma schema, API services, worker pipelines, retrieval strategies, reranking mechanics, evaluation framework, and performance instrumentation.

---

## 1. Executive Summary

Cortex is a backend-focused learning project designed to master practical Retrieval-Augmented Generation (RAG). Its primary objectives include document ingestion and chunking, vector embedding generation, pgvector similarity search, PostgreSQL full-text search (FTS), Reciprocal Rank Fusion (RRF), optional LLM reranking via Gemini, and systematic retrieval evaluation.

### High-Level Verdict
The project demonstrates strong architectural foundations: clean module layering (application, domain, infrastructure, presentation), pure mathematical implementations for RRF and IR metrics (nDCG@5, MRR@5, Recall@5), resilient error fallback in reranking, and an evaluation harness with caching and fingerprinting. The test suite in `apps/api` passes 182 of 182 tests.

However, several critical and high-priority backend bugs undermine data integrity, system security, and retrieval reliability:
1. **Critical Retrieval Leak:** `PgVectorRepository` omits a `document.status = 'READY'` check in both vector and full-text search queries, allowing chunks from `FAILED` or incomplete documents to enter RAG context.
2. **Worker Denial-of-Service / Freeze:** `FixedSizeChunker` enters an infinite loop if `chunkOverlap >= chunkSize`, and neither the Zod schema nor the configuration update use case validates this invariant.
3. **Configuration Multiplicity & Race Conditions:** Multiple `RetrievalConfig` rows can be created for a single user due to a missing `@unique` constraint on `userId`, causing non-deterministic configuration lookups across upload, worker processing, and chat.
4. **Broken Session Authorization:** `chatController.ask` omits session ownership verification, allowing any authenticated user to append messages and execute answers against another user's chat session.
5. **Zero Worker Test Coverage:** `apps/worker` has zero tests covering chunking, parsers, or document processing.

This document provides an exhaustive, evidence-based audit distinguishing confirmed bugs from optional improvements, followed by a prioritized implementation roadmap and a dedicated reranking enhancement plan.

---

## 2. Current Architecture Overview

Cortex is organized as a pnpm workspace consisting of two primary backend services, a placeholder web application, and shared database infrastructure:

```mermaid
flowchart TD
    subgraph ClientLayer [Client & Evaluation]
        CLI[Evaluation CLI: evaluate-retrieval]
        HTTPClient[HTTP Client: /chat, /documents]
    end

    subgraph FastifyAPI [apps/api: Fastify Port 3001]
        AuthMod[Auth Module: JWT & Bcrypt]
        DocMod[Documents Module: Upload & Reprocess]
        RetConfigMod[RetrievalConfig Module]
        ChatMod[Chat Module: /ask & /stream]
        RetPipeline[RetrievalPipeline]
        EvalMod[Evaluation Module: Runner, Metrics, Cache]
    end

    subgraph QueueStorage [Background Infrastructure]
        Redis[(Redis: BullMQ Queue 'document-ingestion')]
        DiskStore[(Local Disk FileStorage: /uploads)]
    end

    subgraph WorkerService [apps/worker: Fastify Port 3002]
        DocWorker[BullMQ Worker]
        DocProcessor[DocumentProcessor]
        Parsers[Parsers: PDF & Markdown]
        Chunker[FixedSizeChunker]
        WorkerEmbed[EmbeddingService: gemini-embedding-001]
    end

    subgraph Database [PostgreSQL + pgvector]
        UserTable[(User)]
        DocTable[(Document)]
        ChunkTable[(Chunk: vector 3072)]
        ConfigTable[(RetrievalConfig)]
        ChatSessionTable[(ChatSession)]
        ChatMessageTable[(ChatMessage)]
    end

    subgraph ExternalLLM [Google Gemini API]
        GeminiEmbed[Embeddings: gemini-embedding-001]
        GeminiRerank[Reranker: gemini-3.5-flash-lite]
        GeminiGen[Answer Generation: gemini-3.5-flash-lite]
    end

    HTTPClient --> FastifyAPI
    CLI --> FastifyAPI
    DocMod --> DiskStore
    DocMod --> Redis
    Redis --> DocWorker
    DocWorker --> DocProcessor
    DocProcessor --> Parsers
    DocProcessor --> Chunker
    DocProcessor --> WorkerEmbed
    WorkerEmbed --> GeminiEmbed
    DocProcessor --> Database
    ChatMod --> RetPipeline
    RetPipeline --> Database
    RetPipeline --> GeminiRerank
    ChatMod --> GeminiGen
```

### Core Workflows Trace

#### 1. Ingestion & Indexing Workflow
1. User uploads a file (PDF, Markdown, or text) via `POST /documents` (`documentController.upload` in [document.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/documents/presentation/document.controller.ts#L31-L99)).
2. `UploadDocument.execute` in [upload-document.ts](file:///d:/rudra/Cortex/apps/api/src/modules/documents/application/upload-document.ts#L25-L55) saves the file buffer to disk via `FileStorage`, retrieves or creates a `RetrievalConfig` row, creates a `Document` record in `PENDING` status, and enqueues the document ID to BullMQ (`document-ingestion` queue).
3. `apps/worker` dequeues the job via `documentWorker` in [document.worker.ts](file:///d:/rudra/Cortex/apps/worker/src/workers/document.worker.ts#L7-L14).
4. `DocumentProcessor.process` in [document.processor.ts](file:///d:/rudra/Cortex/apps/worker/src/processors/document.processor.ts#L13-L95) sets document status to `PROCESSING`, parses raw text using `PdfParser` or `MarkdownParser`, reads chunking parameters (`chunkSize`, `chunkOverlap`) from `document.retrievalConfig`, chunks text using `FixedSizeChunker`, inserts raw chunk rows in PostgreSQL via `PrismaChunkRepository.createMany`, calls `GeminiEmbeddingStrategy.generateEmbedding` sequentially for each chunk, updates each chunk's `embedding` vector column, and marks the document `READY`.

#### 2. Query Retrieval & Generation Workflow
1. User submits a question via `POST /chat` (`/ask` or `/stream` in [chat.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/presentation/chat.controller.ts#L29-L93)).
2. `GenerateAnswer.execute` in [GenerateAnswer.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/application/GenerateAnswer.ts#L37-L131) records the user message in `ChatMessage`, loads user configuration via `configRepository.findByUserId(userId)`, embeds the question using `EmbedQuery`, and delegates to `RetrievalStrategy` (`VectorSearch`, `FullTextSearch`, or `HybridSearch`).
3. If `retrievalStrategy` is `HYBRID`, `HybridSearch.execute` in [HybridSearch.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/application/HybridSearch.ts#L14-L108) runs vector search and full-text search concurrently, fuses candidate lists using Reciprocal Rank Fusion ($RRF\_K = 60$), tie-breaks alphabetically by `chunkId`, and returns candidates up to the requested candidate limit.
4. `applyReranking` in [RetrievalPipeline.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/application/RetrievalPipeline.ts#L28-L58) checks `config.enableReranking`. If enabled, `GeminiReranker.rerank` in [GeminiReranker.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/application/GeminiReranker.ts#L137-L293) sends a structured prompt to Gemini with truncated passages ($\le 500$ chars), validates the returned permutation, appends candidates exceeding the 30-candidate cap, and slices to `config.topK`. If disabled or if the LLM call fails/times out, the original retrieval order is preserved.
5. `ContextBuilder.execute` formats the top-K chunks into structured sources `[Source 1] ...`, `BuildPrompt.execute` injects them into the system instruction, and `GeminiGenerationStrategy` generates the final text or token stream. The assistant response is persisted in `ChatMessage`.

---

## 3. What Is Already Working Correctly

The codebase contains several high-quality, verified implementations:

1. **Reciprocal Rank Fusion (RRF) Logic:**
   - [HybridSearch.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/application/HybridSearch.ts#L41-L86) correctly implements the Cormack et al. formula $RRF(d) = \sum \frac{1}{k + r_i}$ with $k = 60$. Ranks are strictly 1-indexed (`index + 1`), deduplication is tracked via a Map, multi-list hits accumulate scores properly, and ties are resolved deterministically using `idA.localeCompare(idB)`. Verified by 10 passing unit tests in [HybridSearch.test.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/application/HybridSearch.test.ts).

2. **Reranker Fault Tolerance & Invariant Preservation:**
   - [GeminiReranker.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/application/GeminiReranker.ts) implements an exemplary fail-safe pattern. It enforces a 12-second timeout using `AbortController` and `Promise.race`, uses JSON schema-constrained integer permutation output, validates permutations strictly via `parsePermutation`, handles candidates beyond 30 by preserving and appending them in retrieval order, and falls back to original retrieval order on any error without failing the HTTP request. Verified by 21 unit tests in [GeminiReranker.test.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/application/GeminiReranker.test.ts).

3. **Atomic Configuration Updates (Compare-And-Set):**
   - [UpdateConfig.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/application/UpdateConfig.ts#L49-L130) and [prisma-retrieval-config.repository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/infrastructure/prisma-retrieval-config.repository.ts#L71-L87) use `updateManyAndReturn` with an `expected` filter condition, creating an atomic single-statement compare-and-set guard that prevents race conditions without heavy transaction overhead.

4. **IR Metric Calculations:**
   - [MetricCalculator.ts](file:///d:/rudra/Cortex/apps/api/src/modules/evaluation/domain/MetricCalculator.ts) strictly implements TREC-standard formulas for Recall@K (true total relevant denominator), MRR@K (first relevant item reciprocal rank), DCG@K (exponential gain $(2^{\text{rel}} - 1) / \log_2(i + 1)$), IDCG@K, and nDCG@K. Handles undefined metrics safely via `null` and tracks excluded counts cleanly.

5. **Evaluation Candidate Pool Caching & Multi-Tier Fingerprinting:**
   - [CandidatePoolCache.ts](file:///d:/rudra/Cortex/apps/api/src/modules/evaluation/infrastructure/CandidatePoolCache.ts) implements atomic file I/O (write to `.tmp` then rename) and computes deterministic SHA-256 fingerprints across query text, dataset judgments, and corpus documents. Enables zero-token, reproducible offline reranking evaluation.

6. **End-to-End Latency Instrumentation:**
   - [stageLog.ts](file:///d:/rudra/Cortex/apps/api/src/modules/shared/stageLog.ts) captures granular millisecond execution timings across `message.user.save`, `embed.gemini`, `db.vector`, `db.fts`, `retrieval.rrf`, `rerank`, `generation.first_token`, and `generation.total`. Real telemetry logged in `apps/api/perf.log` provides hard empirical data for performance analysis.

---

## 4. Confirmed Bugs and Issues

### Summary Table

| Issue | Evidence | Impact | Priority | Recommended Action |
|---|---|---|---|---|
| Chunks from non-READY documents leaked in retrieval | [PgVectorRepository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts#L40-L45), [L81-L86](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts#L81-L86) | Chunks from failed/processing documents pollute search and context | **Priority 1** | Add `AND d.status = 'READY'` to both SQL queries |
| Infinite loop in `FixedSizeChunker` when overlap $\ge$ chunkSize | [fixed-size.chunker.ts](file:///d:/rudra/Cortex/apps/worker/src/chunking/fixed-size.chunker.ts#L27), [retrieval-config.schema.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/presentation/retrieval-config.schema.ts#L9-L13) | Freezes Node.js worker event loop completely | **Priority 1** | Add Zod `.refine()` and use case check `chunkOverlap < chunkSize` |
| Multiple `RetrievalConfig` rows per user | [schema.prisma](file:///d:/rudra/Cortex/apps/api/prisma/schema.prisma#L117-L144), [retrieval-config.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/presentation/retrieval-config.controller.ts#L12-L19) | Non-deterministic config lookups, user updates ignored | **Priority 1** | Add `@unique` on `userId` in `RetrievalConfig` or use find-or-create |
| Missing chat session authorization in `POST /chat` | [chat.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/presentation/chat.controller.ts#L29-L43) | Any authenticated user can read/write to other users' sessions | **Priority 1** | Verify session existence and `session.userId === request.user.userId` |
| Orphaned chunks on embedding failure & non-atomic reprocessing | [document.processor.ts](file:///d:/rudra/Cortex/apps/worker/src/processors/document.processor.ts#L66-L94), [reprocess-document.ts](file:///d:/rudra/Cortex/apps/api/src/modules/documents/application/reprocess-document.ts#L36-L50) | Incomplete chunk sets left in DB; reprocessing destroys existing chunks prematurely | **Priority 2** | Clean up chunks on failure; delete previous chunks in worker only upon new success |
| Worker embedding dimension validation missing | [embedding.service.ts](file:///d:/rudra/Cortex/apps/worker/src/embeddings/embedding.service.ts#L21-L34) vs [GeminiEmbeddingStrategy.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/strategies/GeminiEmbeddingStrategy.ts#L46-L50) | Dimension mismatches fail late at raw SQL vector cast | **Priority 2** | Add `if (values.length !== 3072)` check in worker |
| FTS natural language query brittleness | [PgVectorRepository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts#L83) | Long conversational queries return 0 FTS results | **Priority 2** | Switch to `websearch_to_tsquery` or keyword sanitization |
| Missing database indexes for pgvector and FTS | [prisma/migrations](file:///d:/rudra/Cortex/apps/api/prisma/migrations) | Sequential table scans on chunk embeddings and tsvector | **Priority 2** | Add HNSW vector index and GIN tsvector index migrations |
| Zero test coverage in `apps/worker` | [apps/worker](file:///d:/rudra/Cortex/apps/worker) | Chunker, parsers, and processor changes lack test verification | **Priority 2** | Add unit tests for `FixedSizeChunker` and parsers |
| Reranker adds 1.5s–9s latency to streaming chat TTFT | [GenerateStreamingAnswer.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/application/GenerateStreamingAnswer.ts#L90-L96), [perf.log](file:///d:/rudra/Cortex/apps/api/perf.log) | High Time to First Token on streaming requests | **Priority 4** | Implement streaming rerank pipeline / parallel candidate pre-eval |
| Chat conversation history is never passed to prompt | [GenerateAnswer.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/application/GenerateAnswer.ts#L93-L106), [BuildPrompt.ts](file:///d:/rudra/Cortex/apps/api/src/modules/prompt/application/BuildPrompt.ts) | Chat is stateless; cannot ask follow-up questions | **Priority 3** | Include previous messages in context builder |
| `GetChatHistory` use case has no API route | [chat.routes.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/presentation/chat.routes.ts), [GetChatHistory.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/application/GetChatHistory.ts) | Inability to inspect prior chat session messages via API | **Priority 3** | Register `GET /chat/sessions/:id/messages` |
| `prisma.config.ts` TS2353 type error | [prisma.config.ts](file:///d:/rudra/Cortex/apps/api/prisma.config.ts#L11) | `tsc --noEmit` fails on API package | **Priority 3** | Remove unsupported `datasource` property |

---

### Detailed Analysis of Confirmed Bugs

#### Finding 1: Chunks from Non-READY Documents Leaked in Retrieval (Confirmed Bug)
- **Observed Behaviour:** Vector search and full-text search retrieve and return chunks belonging to documents that failed processing or are currently in progress.
- **File Reference:** [PgVectorRepository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts#L40-L45) & [L81-L86](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts#L81-L86):
  ```sql
  -- Vector search:
  WHERE
    d."userId" = ${userId}
    AND c.embedding IS NOT NULL
    AND 1 - (c.embedding <=> ${vector}::vector) >= ${similarityThreshold}

  -- Full-text search:
  WHERE
    d."userId" = ${userId}
    AND to_tsvector('english', c.content) @@ plainto_tsquery('english', ${query})
  ```
- **Why It Matters:** When document processing fails during embedding generation (e.g. Gemini quota limits, network error on chunk 4 of 10), chunks 1 to 3 remain in PostgreSQL with valid embeddings while the document status is marked `FAILED`. Retrieval retrieves these orphaned, partial chunks and feeds them into the RAG context. In FTS, chunks do not even require embeddings, so any raw chunk inserted before worker failure is searchable.
- **Realistic Scenario:** A user uploads a confidential draft policy that fails parsing or embedding halfway. The document shows `status: "FAILED"` in the UI, but its contents continue to appear in answers generated by `/chat`.
- **Status:** Confirmed.
- **Tests:** Not covered by existing tests.
- **Recommended Action:** Add `AND d.status = 'READY'` to the `WHERE` clauses in both `search` and `fullTextSearch` in [PgVectorRepository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts).

---

#### Finding 2: Unchecked Infinite Loop in Chunker when `chunkOverlap >= chunkSize` (Confirmed Bug)
- **Observed Behaviour:** If a user updates their retrieval config setting `chunkOverlap` equal to or greater than `chunkSize`, processing any document causes the worker process to freeze in an infinite while loop.
- **File Reference:**
  1. [fixed-size.chunker.ts](file:///d:/rudra/Cortex/apps/worker/src/chunking/fixed-size.chunker.ts#L16-L28):
     ```ts
     while (start < text.length) {
       const end = Math.min(start + this.chunkSize, text.length);
       const content = text.slice(start, end);
       chunks.push({ ... });
       start += this.chunkSize - this.overlap; // When chunkSize <= overlap, start never increases!
     }
     ```
  2. [retrieval-config.schema.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/presentation/retrieval-config.schema.ts#L9-L13):
     ```ts
     chunkSize: z.number().int().min(1).optional(),
     chunkOverlap: z.number().int().min(0).optional(),
     // No cross-field validation checking chunkOverlap < chunkSize!
     ```
  3. [UpdateConfig.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/application/UpdateConfig.ts#L49-L67):
     Checks `effectiveCandidateK >= effectiveTopK`, but does not check `effectiveOverlap < effectiveChunkSize`.
- **Why It Matters:** Any user updating configuration with `chunkSize: 200, chunkOverlap: 200` permanently blocks the BullMQ worker event loop, halting background document processing for all users on that worker node.
- **Status:** Confirmed.
- **Tests:** `UpdateConfig.test.ts` passes because it only tests reranking parameters.
- **Recommended Action:**
  1. Add a Zod `.refine()` rule in [retrieval-config.schema.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/presentation/retrieval-config.schema.ts) requiring `chunkOverlap < chunkSize` when both are present.
  2. Add effective-value validation in [UpdateConfig.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/application/UpdateConfig.ts): `if (effectiveOverlap >= effectiveChunkSize) throw new Error(...)`.
  3. In [fixed-size.chunker.ts](file:///d:/rudra/Cortex/apps/worker/src/chunking/fixed-size.chunker.ts), throw an explicit constructor error if `overlap >= chunkSize`.

---

#### Finding 3: Multiple RetrievalConfig Records Per User Leading to Inconsistent Configuration (Confirmed Bug)
- **Observed Behaviour:** A single user can have multiple `RetrievalConfig` rows in the database.
- **File Reference:**
  1. [schema.prisma](file:///d:/rudra/Cortex/apps/api/prisma/schema.prisma#L117-L144):
     `userId String` on `RetrievalConfig` lacks `@unique`.
  2. [retrieval-config.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/presentation/retrieval-config.controller.ts#L12-L29):
     `POST /retrieval-config` directly executes `createConfig.execute(request.user.userId)` without checking if one already exists.
  3. [prisma-retrieval-config.repository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/infrastructure/prisma-retrieval-config.repository.ts#L20-L26):
     ```ts
     async findByUserId(userId: string) {
       return prisma.retrievalConfig.findFirst({
         where: { userId }, // No orderBy! Arbitrary row returned when multiple exist
       });
     }
     ```
- **Why It Matters:** If multiple configs exist for a user, calling `PUT /retrieval-config/:id` updates only the specified row. Subsequent calls to `/chat` use `findByUserId`, which non-deterministically selects whichever row PostgreSQL returns first. The user's changes to `topK`, `similarityThreshold`, `retrievalStrategy`, or `enableReranking` may never take effect.
- **Status:** Confirmed.
- **Tests:** Not covered by existing tests.
- **Recommended Action:** Make `RetrievalConfig.userId` unique via a schema migration (or implement `upsert` in repository/use case), and ensure `POST /retrieval-config` returns the existing configuration if already present.

---

#### Finding 4: Missing Chat Session Ownership Verification in `POST /chat` (Confirmed Security Bug)
- **Observed Behaviour:** The non-streaming chat endpoint accepts any `sessionId` without verifying that the session belongs to the authenticated user.
- **File Reference:**
  - In [chat.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/presentation/chat.controller.ts#L56-L74), `stream` properly checks:
    ```ts
    const session = await sessionRepository.findById(body.sessionId);
    if (!session) return reply.status(404).send({ message: "Chat session not found" });
    if (session.userId !== request.user.userId) return reply.status(403).send({ message: "Forbidden" });
    ```
  - In [chat.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/presentation/chat.controller.ts#L29-L43), `ask` simply calls:
    ```ts
    const response = await generateAnswer.execute({
      question: body.question,
      sessionId: body.sessionId,
      userId: request.user.userId,
      requestId: request.id,
    });
    ```
  - In [GenerateAnswer.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/application/GenerateAnswer.ts#L41-L45), `GenerateAnswer` directly writes to `this.messageRepository.create({ sessionId, role: MessageRole.USER, content: question })` without inspecting session ownership.
- **Why It Matters:** User A can inject questions and generate answers inside User B's chat session simply by providing User B's `sessionId`. If an invalid `sessionId` is passed, it triggers a foreign key constraint violation database error (HTTP 500) instead of a clean 404.
- **Status:** Confirmed.
- **Tests:** No controller test exists for `chat.controller.ts`.
- **Recommended Action:** Align `chatController.ask` with `chatController.stream` by verifying session existence and ownership before calling `generateAnswer.execute()`.

---

## 5. Potential Issues Requiring Further Verification

The following items are potential risks or partial discrepancies identified during code review that do not immediately break core execution but require attention:

### 1. Model Availability & Fallback Behavior
- **Investigation:** Both [GeminiGenerationStrategy.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/infrastructure/strategies/GeminiGenerationStrategy.ts#L22) and [GeminiReranker.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/application/GeminiReranker.ts#L6) hardcode model string `"gemini-3.5-flash-lite"`.
- **Evidence:** `apps/api/perf.log` shows real calls succeeded with duration 1183ms–1434ms. However, `gemini-3.5-flash-lite` is an atypical model name for Google's public GenAI API (standard names include `gemini-1.5-flash`, `gemini-2.0-flash`, `gemini-2.0-flash-lite`).
- **Verification Needed:** If Google deprecates or changes alias availability for `gemini-3.5-flash-lite`, answer generation will throw an error and reranker will silently fall back to retrieval order.
- **Recommended Action:** Parameterize model names via environment variables (`GEMINI_MODEL=gemini-2.0-flash`, `GEMINI_RERANK_MODEL=gemini-2.0-flash-lite`) with sensible defaults.

### 2. Full-Text Search AND Semantics with Conversational Queries
- **Investigation:** [PgVectorRepository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts#L83) uses `plainto_tsquery('english', ${query})`.
- **Evidence:** `plainto_tsquery` joins all tokens with boolean `AND`. A natural query like *"What is the Reciprocal Rank Fusion constant k in Cortex?"* requires all terms (`reciproc & rank & fusion & constant & k & cortex`) to match.
- **Impact on Hybrid Retrieval:** When FTS returns 0 rows on conversational queries, `HybridSearch` effectively degrades to pure Vector search.
- **Verification Needed:** Test FTS matching rates across typical natural language questions vs extracted keyword queries.

### 3. Character Count vs. Token Count in Chunker
- **Investigation:** In [fixed-size.chunker.ts](file:///d:/rudra/Cortex/apps/worker/src/chunking/fixed-size.chunker.ts#L24), `tokenCount` is populated as:
  ```ts
  tokenCount: content.length, // we'll replace with real token counting later
  ```
- **Impact:** `tokenCount` stores character length rather than token count. While this does not break retrieval or embedding generation (Gemini handles the actual tokens), downstream prompt token estimators or context budgeters that rely on `Chunk.tokenCount` will over-estimate token counts by a factor of 3 to 4.

---

## 6. Priority 1 — Fix Immediately

*Criteria: Genuine bugs, broken workflows, incorrect results, data consistency problems, or issues that prevent the main RAG workflow from working reliably.*

### 1. Filter Non-READY Documents in Retrieval
- **Files:** [PgVectorRepository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts)
- **Lines:** 40–47, 81–87
- **Action:** Add `AND d.status = 'READY'` to both SQL queries.
```sql
-- Vector search fix:
WHERE
  d."userId" = ${userId}
  AND d.status = 'READY'
  AND c.embedding IS NOT NULL
  AND 1 - (c.embedding <=> ${vector}::vector) >= ${similarityThreshold}

-- FTS fix:
WHERE
  d."userId" = ${userId}
  AND d.status = 'READY'
  AND to_tsvector('english', c.content) @@ plainto_tsquery('english', ${query})
```

### 2. Prevent Chunker Infinite Loop (`chunkOverlap >= chunkSize`)
- **Files:**
  - [retrieval-config.schema.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/presentation/retrieval-config.schema.ts)
  - [UpdateConfig.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/application/UpdateConfig.ts)
  - [fixed-size.chunker.ts](file:///d:/rudra/Cortex/apps/worker/src/chunking/fixed-size.chunker.ts)
- **Action:**
  1. Add `.refine()` to `updateConfigSchema` ensuring `chunkOverlap < chunkSize` when both are defined.
  2. In `UpdateConfig.execute`, validate `effectiveOverlap < effectiveChunkSize`.
  3. In `FixedSizeChunker` constructor, add safety guard:
     ```ts
     if (this.overlap >= this.chunkSize) {
       throw new Error(`chunkOverlap (${this.overlap}) must be strictly less than chunkSize (${this.chunkSize})`);
     }
     ```

### 3. Enforce Unique User RetrievalConfig
- **Files:**
  - [schema.prisma](file:///d:/rudra/Cortex/apps/api/prisma/schema.prisma)
  - [retrieval-config.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/presentation/retrieval-config.controller.ts)
  - [prisma-retrieval-config.repository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/infrastructure/prisma-retrieval-config.repository.ts)
- **Action:**
  1. Update `schema.prisma`: `userId String @unique` on `RetrievalConfig`.
  2. In `retrievalConfigController.create`: if configuration already exists for `request.user.userId`, return the existing config (status 200/201) rather than creating a duplicate.

### 4. Authorize Chat Session in `POST /chat` (`ask`)
- **Files:** [chat.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/presentation/chat.controller.ts)
- **Lines:** 29–43
- **Action:** Check that the session exists and belongs to `request.user.userId` before calling `generateAnswer.execute()`. Return 404 if missing, 403 if user mismatch.

---

## 7. Priority 2 — Fix Before Backend Completion

*Criteria: Important missing behaviour, incomplete integration, weak error handling, or testing gaps affecting intended functionality.*

### 1. Document Reprocessing & Worker Failure Cleanup
- **Files:**
  - [reprocess-document.ts](file:///d:/rudra/Cortex/apps/api/src/modules/documents/application/reprocess-document.ts)
  - [document.processor.ts](file:///d:/rudra/Cortex/apps/worker/src/processors/document.processor.ts)
- **Action:**
  - In `DocumentProcessor.process`, wrap chunk insertion and embedding updates in a try-catch. If processing fails midway, delete any chunks inserted for that document ID to prevent partial chunk pollution.
  - Do not delete existing chunks in `ReprocessDocument.execute` before the worker runs; delete old chunks inside `DocumentProcessor` only after new parsing succeeds.

### 2. Worker Embedding Dimension Validation
- **Files:** [embedding.service.ts](file:///d:/rudra/Cortex/apps/worker/src/embeddings/embedding.service.ts)
- **Action:** Add `if (values.length !== 3072) throw new Error(...)` to match `GeminiEmbeddingStrategy` in API.

### 3. Robust Full-Text Search with Natural Language Queries
- **Files:** [PgVectorRepository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts)
- **Action:** Replace `plainto_tsquery('english', ${query})` with `websearch_to_tsquery('english', ${query})`. `websearch_to_tsquery` supports phrases, unquoted terms, and does not fail when non-matching filler words are present.

### 4. Database Indexing for PgVector and FTS
- **Files:** New Prisma migration in `apps/api/prisma/migrations`
- **Action:** Add vector index and GIN full-text index:
  ```sql
  CREATE INDEX IF NOT EXISTS "chunk_embedding_cosine_idx" 
  ON "Chunk" USING hnsw ("embedding" vector_cosine_ops);

  CREATE INDEX IF NOT EXISTS "chunk_content_fts_idx" 
  ON "Chunk" USING gin (to_tsvector('english', "content"));
  ```

### 5. Unit Tests for Worker Services
- **Files:** `apps/worker/src/__tests__`
- **Action:** Add unit tests for `FixedSizeChunker` (chunk boundaries, overlap, edge cases, error on overlap $\ge$ size) and `PdfParser` / `MarkdownParser`.

---

## 8. Priority 3 — Improvements That Can Wait

*Criteria: Useful enhancements that are not necessary to get the current project working correctly.*

1. **Multi-Turn Chat History Context:**
   - In [GenerateAnswer.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/application/GenerateAnswer.ts) and [BuildPrompt.ts](file:///d:/rudra/Cortex/apps/api/src/modules/prompt/application/BuildPrompt.ts), fetch the last $N$ messages from `ChatMessage` and prepend them into the prompt so the user can ask conversational follow-up questions.
2. **Expose `GetChatHistory` Route:**
   - Add `GET /chat/sessions/:id/messages` in [chat.routes.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/presentation/chat.routes.ts) using the existing `GetChatHistory` use case.
3. **Clean Up `prisma.config.ts` Type Error:**
   - Remove unsupported `datasource` block from [prisma.config.ts](file:///d:/rudra/Cortex/apps/api/prisma.config.ts) to ensure clean `tsc --noEmit` across all workspaces.
4. **Real Token Counting in Chunker:**
   - Replace `tokenCount: content.length` in `FixedSizeChunker` with a lightweight BPE tokenizer or accurate approximation ($\approx \text{chars} / 4$).
5. **Configurable Environment Variables for Models:**
   - Allow `GEMINI_MODEL`, `GEMINI_EMBEDDING_MODEL`, and `GEMINI_RERANK_MODEL` to be set via `.env`.

---

## 9. Dedicated Reranking Improvement Roadmap

### Current Reranking Architecture & Limitations

The current reranking pipeline uses a **listwise LLM reranking strategy** backed by Gemini structured output:
```
Query ──► Hybrid Retrieval ──► Candidate Pool (K=20..30) ──► Gemini Prompt (Structured JSON) ──► Reordered Top-K
```

#### Key Limitations:
1. **Severe Latency Penalty on Streaming:**
   - In `GenerateStreamingAnswer`, `applyReranking` blocks until the complete listwise ranking returns. Telemetry in `perf.log` records rerank latencies of **1.44s to 8.93s**, directly degrading Time to First Token (TTFT) from $\approx 900\text{ms}$ to over $9\text{s}$.
2. **Strict 30-Candidate Cap:**
   - The model context window can easily handle more text, but structured output permutations of large integer lists become unreliable and slow beyond 30 items.
3. **High Token Consumption:**
   - Sending 20–30 passages (up to 500 characters each) costs $\approx 1,000$ to $1,500$ prompt tokens per user question solely for ranking.
4. **Lack of Continuous Relevance Scores:**
   - Listwise permutation produces an ordered rank, but no calibrated confidence score. Chunks keep their initial RRF scores, making downstream thresholding impossible.

---

### Step-by-Step Reranking Improvement Plan

```mermaid
flowchart TD
    Step1[Step 1: Build Ground-Truth Dataset] --> Step2[Step 2: Establish Offline Baseline]
    Step2 --> Step3[Step 3: Measure Reranking Lift]
    Step3 --> Step4{Statistically Significant Lift?}
    Step4 -- No --> Step5[Refine Prompt, Candidate Pool & Fusion K]
    Step5 --> Step3
    Step4 -- Yes --> Step6[Step 4: Latency & Cost Optimization]
    Step6 --> Step7[Step 5: Production Rollout as Default]
```

#### Step 1: Curate a Ground-Truth Evaluation Dataset
- Create a verified evaluation dataset in `apps/api/src/modules/evaluation/datasets/` containing at least 20–30 realistic domain queries based on actual documents ingested in Cortex.
- Annotate judgments with graded relevance:
  - `2`: Directly answers the question (primary fact/passage).
  - `1`: Relevant background or context.
  - `0`: Irrelevant / distractor.

#### Step 2: Establish the Offline Baseline (Experiment A)
- Run offline evaluation with reranking disabled:
  ```bash
  pnpm --filter api eval:retrieval -- --dataset src/modules/evaluation/datasets/cortex-eval-v1.json --user-id <userId> --strategy HYBRID --top-k 5
  ```
- Record baseline scorecard:
  - **Recall@5 (Lenient & Strict)**
  - **MRR@5**
  - **nDCG@5**

#### Step 3: Measure Reranking Effectiveness (Experiment B)
- Run evaluation with Gemini reranking enabled over the exact same candidate pool:
  - Measure **$\Delta \text{nDCG@5}$** and **$\Delta \text{MRR@5}$**.
  - Measure **Win / Tie / Loss** ratio across queries.
- **Go-Live Gate:** Reranking should only be enabled by default if:
  1. $\Delta \text{nDCG@5} \ge +0.08$ ($+8\%$ relative lift over baseline).
  2. Loss rate $\le 10\%$ of evaluated queries.
  3. p95 rerank latency $\le 2,500\text{ms}$.

#### Step 4: Candidate Pool Sizing & Strategy Tuning
- Evaluate candidate pool sizes ($K \in \{10, 15, 20, 25, 30\}$):
  - Measure Candidate Recall@K (the theoretical upper bound of reranking).
  - Determine the inflection point where increasing candidate pool size yields diminishing recall returns while linearly increasing rerank latency and token cost.

#### Step 5: Latency and Streaming Optimization
- For `/stream`, investigate parallel candidate pre-filtering or speculative streaming:
  - If candidate #1 has high cosine similarity ($> 0.85$) and top RRF rank, begin streaming from candidate #1 immediately while reranking remaining candidates in background.
  - Or switch from full listwise prompt to a faster pairwise/pointwise scoring model if latency remains above acceptable bounds.

---

## 10. Evaluation Framework Review

### What Is Genuinely Useful
- **Stateless Metric Calculator:** [MetricCalculator.ts](file:///d:/rudra/Cortex/apps/api/src/modules/evaluation/domain/MetricCalculator.ts) is clean, deterministic, well-isolated, and mathematically sound.
- **Single-Candidate Pool Shared Evaluation:** [EvaluationRunner.ts](file:///d:/rudra/Cortex/apps/api/src/modules/evaluation/application/EvaluationRunner.ts) evaluates both Experiment A (baseline RRF) and Experiment B (reranking) over the exact same retrieved candidate snapshot, guaranteeing an apples-to-apples comparison.
- **Permutation Validation & Telemetry Tracking:** Validates that the reranker did not drop, hallucinate, or duplicate candidate IDs, and categorizes failure types (`timeout`, `http_429`, `invalid_response`).
- **Markdown and JSON Reporters:** Produces human-readable scorecards and machine-readable run results for regression tracking.

### What Is Overly Complicated for this Learning Project
- **Multi-Tier Corpus Fingerprinting & Alignment CLI (`align-dataset.ts`):**
  - While theoretically sophisticated (tracking SHA-256 hashes of normalized chunk contents across re-indexing), in a personal learning project where documents are static or re-uploaded infrequently, maintaining text-anchor realignments introduces excessive moving parts.
  - Storing direct document titles, query questions, and expected answers in a straightforward JSON benchmark file is sufficient for verifying RAG retrieval improvements.

---

## 11. Recommended Implementation Sequence

To resolve issues efficiently without breaking working features or thrashing across files, follow this 4-step sequence:

```mermaid
flowchart LR
    P1[Step 1: Priority 1 Fixes] --> P2[Step 2: Priority 2 Ingestion & DB Fixes]
    P2 --> P3[Step 3: Verification & Test Coverage]
    P3 --> P4[Step 4: Reranking Evaluation Phase]
```

### Step 1: Immediate Bug Fixes (Priority 1)
1. **Retrieval Filter:** In [PgVectorRepository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts), add `AND d.status = 'READY'` to `search` and `fullTextSearch`.
2. **Chunker Validation:** In [retrieval-config.schema.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/presentation/retrieval-config.schema.ts), [UpdateConfig.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/application/UpdateConfig.ts), and [fixed-size.chunker.ts](file:///d:/rudra/Cortex/apps/worker/src/chunking/fixed-size.chunker.ts), enforce `chunkOverlap < chunkSize`.
3. **Session Ownership Guard:** In [chat.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/chat/presentation/chat.controller.ts), check session existence and user ownership in `ask`.
4. **Config Uniqueness:** In [schema.prisma](file:///d:/rudra/Cortex/apps/api/prisma/schema.prisma) and [retrieval-config.controller.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval-config/presentation/retrieval-config.controller.ts), ensure single `RetrievalConfig` per user.

### Step 2: Ingestion Resilience & Search Quality (Priority 2)
1. **Worker Failure Cleanup:** In [document.processor.ts](file:///d:/rudra/Cortex/apps/worker/src/processors/document.processor.ts), clean up inserted chunks on embedding failure.
2. **Worker Embedding Dimension Check:** In [embedding.service.ts](file:///d:/rudra/Cortex/apps/worker/src/embeddings/embedding.service.ts), add dimension check (`3072`).
3. **FTS Query Enhancement:** In [PgVectorRepository.ts](file:///d:/rudra/Cortex/apps/api/src/modules/retrieval/infrastructure/PgVectorRepository.ts), switch `plainto_tsquery` to `websearch_to_tsquery`.
4. **DB Index Migrations:** Add migration for pgvector HNSW index and GIN tsvector index.

### Step 3: Verification & Worker Test Suite
1. Create unit tests for `FixedSizeChunker` in `apps/worker`.
2. Create unit tests for `DocumentProcessor` error handling.
3. Fix TS2353 error in [prisma.config.ts](file:///d:/rudra/Cortex/apps/api/prisma.config.ts) and verify that `tsc --noEmit` passes across all workspaces.

### Step 4: Reranking Evaluation & Optimization (Priority 4)
1. Assemble a 20-query ground-truth dataset from ingested test documents.
2. Run baseline evaluation (`eval:retrieval`) with reranking disabled.
3. Run treatment evaluation with reranking enabled, measure lift in nDCG@5, and decide whether to enable reranking by default.

---

## 12. Final Definition of Done for the Current Backend

The Cortex backend will be considered complete and ready for frontend integration when the following criteria are met:

1. **Clean Status Invariant:** Chunks from documents with status `FAILED`, `PENDING`, or `PROCESSING` are never returned in vector, full-text, or hybrid retrieval.
2. **Crash-Proof Chunking:** Chunker parameters are strictly validated at HTTP input and use-case levels; invalid overlap settings cannot hang or crash worker processes.
3. **Strict Authorization:** All document, chat session, message, and configuration endpoints strictly enforce tenant isolation (`userId` verification).
4. **Resilient Document Pipeline:** Ingestion failures clean up partial chunks, leaving database state consistent without orphaned embeddings.
5. **Robust Hybrid Retrieval:** Both Vector and FTS branches return relevant candidates for natural language and keyword queries, fused reliably via RRF.
6. **Empirically Evaluated Reranker:** Reranker performance (quality lift vs latency) is benchmarked using the evaluation CLI with documented nDCG@5 and TTFT metrics.
7. **Typecheck & Test Cleanliness:** `pnpm test` and `tsc --noEmit` pass with zero errors across both `apps/api` and `apps/worker`.
