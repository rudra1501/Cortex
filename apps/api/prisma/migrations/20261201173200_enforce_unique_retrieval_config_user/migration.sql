-- Deduplicate any existing RetrievalConfig rows per user before adding unique index.
WITH ranked AS (
  SELECT
    "id",
    "userId",
    FIRST_VALUE("id") OVER (PARTITION BY "userId" ORDER BY "createdAt" ASC, "id" ASC) AS "keepId",
    ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "createdAt" ASC, "id" ASC) AS "rn"
  FROM "RetrievalConfig"
)
UPDATE "Document" d
SET "retrievalConfigId" = r."keepId"
FROM ranked r
WHERE d."retrievalConfigId" = r."id"
  AND r."rn" > 1;

WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "createdAt" ASC, "id" ASC) AS "rn"
  FROM "RetrievalConfig"
)
DELETE FROM "RetrievalConfig"
WHERE "id" IN (SELECT "id" FROM ranked WHERE "rn" > 1);

-- CreateIndex
CREATE UNIQUE INDEX "RetrievalConfig_userId_key" ON "RetrievalConfig"("userId");
