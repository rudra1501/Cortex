-- CreateIndex
CREATE INDEX IF NOT EXISTS "chunk_content_fts_idx"
ON "Chunk" USING gin (to_tsvector('english', "content"));
