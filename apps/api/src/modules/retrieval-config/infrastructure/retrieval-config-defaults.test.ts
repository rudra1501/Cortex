/**
 * Verifies the default RetrievalConfig field values defined in Prisma schema.
 *
 * Ensures newly provisioned user configs (via findOrCreateByUserId, which only
 * supplies userId on create) receive the expected defaults.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const schemaPath = resolve(
  import.meta.dirname,
  "../../../../prisma/schema.prisma",
);

function parseRetrievalConfigDefaults(schemaContent: string) {
  const modelMatch = schemaContent.match(
    /model RetrievalConfig\s*\{([\s\S]*?)\}/,
  );
  assert.ok(modelMatch, "RetrievalConfig model must exist in schema.prisma");

  const body = modelMatch[1];
  const defaults: Record<string, string> = {};

  for (const line of body.split(/\r?\n/)) {
    const match = line.match(/^\s*(\w+)\s+\S+.*?@default\(([^)]+)\)/);
    if (match) {
      defaults[match[1]] = match[2];
    }
  }

  return defaults;
}

test("RetrievalConfig schema defines the expected defaults for unconfigured users", () => {
  const schema = readFileSync(schemaPath, "utf8");
  const defaults = parseRetrievalConfigDefaults(schema);

  assert.equal(defaults.chunkSize, "1000");
  assert.equal(defaults.chunkOverlap, "200");
  assert.equal(defaults.topK, "5");
  assert.equal(defaults.similarityThreshold, "0.3");
  assert.equal(defaults.embeddingStrategy, "GEMINI");
  assert.equal(defaults.retrievalStrategy, "HYBRID");
  assert.equal(defaults.enableReranking, "true");
  assert.equal(defaults.rerankCandidateK, "20");
});
