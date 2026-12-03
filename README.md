# Cortex

Cortex is a Retrieval Engineering project that focuses on building a production-quality document retrieval pipeline.

The project explores the core components of modern RAG systems, including document ingestion, chunking, embeddings, vector search, retrieval configuration, context construction, and response generation.

Instead of relying on high-level frameworks, each component is implemented incrementally to understand how retrieval systems work internally.

```text
Documents
    ↓
Parsing
    ↓
Chunking
    ↓
Embeddings
    ↓
Vector Storage
    ↓
Retrieval
    ↓
Generation
```

---

## Tech Stack

- TypeScript
- Fastify
- PostgreSQL
- pgvector
- Prisma
- Redis
- BullMQ
- Google Gemini
- Docker
- Next.js
- Tailwind CSS

---

## Implemented Features

### Authentication

- User registration and login
- JWT authentication
- Refresh tokens
- Protected routes

### Document Ingestion

- PDF, Markdown, and plain text uploads
- Local file storage
- Background processing with BullMQ
- Text extraction
- Configurable chunking
- Embedding generation
- Vector storage with pgvector
- Document status tracking
- Document reprocessing (if the chunking settings are changed)

### Retrieval

- Query embeddings
- Configurable vector search, full-text search (FTS), and hybrid search (RRF)
- Configurable Top-K and similarity threshold
- Optional Gemini reranking with candidate pool sizing
- Retrieval strategy abstraction
- Context construction
- Prompt building

### Chat

- Chat sessions and message history
- Persistent chat messages
- Server-Sent Events (SSE) streaming
- Retrieved source citations

### Web Interface

- Login and registration (`/login`, `/register`) with automatic access token refresh
- Document upload, live status polling, editing, reprocessing, and deletion (`/documents`)
- Multi-session chat with SSE streaming and expandable retrieved sources (`/chat`)
- Retrieval and chunking configuration UI (`/settings`)

---

## Project Structure

```text
Cortex
├── apps
│   ├── api
│   ├── web
│   └── worker
├── docker
└── packages
```

---

## Getting Started

### Install dependencies

```bash
pnpm install
```

### Start PostgreSQL and Redis

```bash
docker compose -f docker/docker-compose.yml up -d
```

### Run database migrations

```bash
pnpm --filter api prisma migrate dev
```

### Run the applications

```bash
pnpm --filter web dev
pnpm --filter api dev
pnpm --filter worker dev
```

---

## Environment Variables

### `apps/api/.env`

```env
DATABASE_URL=
JWT_SECRET=
REDIS_HOST=
REDIS_PORT=
UPLOAD_DIR=
GEMINI_API_KEY=
CORS_ORIGIN=http://localhost:3000
```

### `apps/worker/.env`

```env
DATABASE_URL=
REDIS_HOST=
REDIS_PORT=
GEMINI_API_KEY=
```

### `apps/web/.env.local`

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
```

---

## Project Milestones

```text
✅ M0 — Project Scaffold

✅ M1 — Authentication & Document Management

✅ M2 — Document Ingestion Pipeline

✅ M3 — Retrieval Pipeline

✅ M4 — Configurable Retrieval & Context Engineering

✅ M5 — Hybrid Retrieval & Reranking

✅ M6 — Web Frontend
```