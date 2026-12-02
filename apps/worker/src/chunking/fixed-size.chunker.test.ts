import { test } from "node:test";
import assert from "node:assert/strict";

import { FixedSizeChunker } from "./fixed-size.chunker.ts";

test("FC-1: splits text into overlapping fixed-size chunks", () => {
  const chunker = new FixedSizeChunker(5, 2);
  const chunks = chunker.chunk("abcdefghij");

  assert.deepEqual(
    chunks.map((c) => ({ index: c.chunkIndex, content: c.content })),
    [
      { index: 0, content: "abcde" },
      { index: 1, content: "defgh" },
      { index: 2, content: "ghij" },
      { index: 3, content: "j" },
    ],
  );
});

test("FC-2: zero overlap produces contiguous non-overlapping chunks", () => {
  const chunker = new FixedSizeChunker(4, 0);
  const chunks = chunker.chunk("abcdefgh");

  assert.deepEqual(
    chunks.map((c) => c.content),
    ["abcd", "efgh"],
  );
});

test("FC-3: empty text returns empty chunk array", () => {
  const chunker = new FixedSizeChunker(100, 20);
  assert.deepEqual(chunker.chunk(""), []);
});

test("FC-4: rejects non-positive chunkSize and invalid overlap", () => {
  assert.throws(() => new FixedSizeChunker(0, 0), /chunkSize \(0\) must be > 0/);
  assert.throws(() => new FixedSizeChunker(-10, 0), /chunkSize \(-10\) must be > 0/);
  assert.throws(() => new FixedSizeChunker(100, -1), /chunkOverlap \(-1\) must be >= 0/);
  assert.throws(
    () => new FixedSizeChunker(200, 200),
    /chunkOverlap \(200\) must be >= 0 and < chunkSize \(200\)/,
  );
  assert.throws(
    () => new FixedSizeChunker(200, 250),
    /chunkOverlap \(250\) must be >= 0 and < chunkSize \(200\)/,
  );
});
