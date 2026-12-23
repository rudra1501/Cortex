-- AlterTable
ALTER TABLE "RetrievalConfig" ALTER COLUMN "similarityThreshold" SET DEFAULT 0.3,
ALTER COLUMN "retrievalStrategy" SET DEFAULT 'HYBRID',
ALTER COLUMN "enableReranking" SET DEFAULT true;
