/**
 * Unit tests for chat session title generation and deterministic fallback.
 *
 * Runner: Node.js built-in test runner. No database, no network.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildFallbackSessionTitle,
  DEFAULT_SESSION_TITLE,
  persistGeneratedTitle,
  sanitizeGeneratedTitle,
  SessionTitleGenerator,
  type TitleModelClient,
} from "./GenerateSessionTitle.ts";

test("buildFallbackSessionTitle normalizes whitespace and preserves short prompts", () => {
  assert.equal(
    buildFallbackSessionTitle("  How   does\n hybrid search work?  "),
    "How does hybrid search work?",
  );
});

test("buildFallbackSessionTitle truncates long prompts on a word boundary", () => {
  const title = buildFallbackSessionTitle(
    "Can you explain how reciprocal rank fusion combines vector similarity and full text search scores?",
    45,
  );

  assert.ok(title.length <= 45);
  assert.ok(title.endsWith("…"));
  assert.equal(title, "Can you explain how reciprocal rank fusion…");
});

test("buildFallbackSessionTitle handles empty strings and single long tokens", () => {
  assert.equal(buildFallbackSessionTitle("   \n\t "), DEFAULT_SESSION_TITLE);

  const singleWord = "a".repeat(80);
  const truncated = buildFallbackSessionTitle(singleWord, 20);
  assert.equal(truncated.length, 20);
  assert.ok(truncated.endsWith("…"));
});

test("sanitizeGeneratedTitle cleans prefixes, quotes, newlines, and trailing punctuation", () => {
  assert.equal(
    sanitizeGeneratedTitle('  Title: "Hybrid Search Architecture." \nExtra line'),
    "Hybrid Search Architecture",
  );
  assert.equal(sanitizeGeneratedTitle("   \n  "), null);
  assert.equal(sanitizeGeneratedTitle('""'), null);
});

test("SessionTitleGenerator returns sanitized Gemini title on success", async () => {
  const client: TitleModelClient = {
    models: {
      async generateContent(params) {
        assert.match(params.contents, /<user_message>/);
        return { text: '  "Retrieval Config Defaults." ' };
      },
    },
  };

  const generator = new SessionTitleGenerator({ client });
  const title = await generator.generate(
    "What is the default retrieval config for new users?",
  );

  assert.equal(title, "Retrieval Config Defaults");
});

test("SessionTitleGenerator falls back when client is missing, errors, or returns empty", async () => {
  const noClient = new SessionTitleGenerator();
  assert.equal(
    await noClient.generate("Explain vector indexing"),
    "Explain vector indexing",
  );

  const failingClient: TitleModelClient = {
    models: {
      async generateContent() {
        throw new Error("API quota exceeded");
      },
    },
  };
  assert.equal(
    await new SessionTitleGenerator({ client: failingClient }).generate(
      "Explain vector indexing",
    ),
    "Explain vector indexing",
  );

  const emptyClient: TitleModelClient = {
    models: {
      async generateContent() {
        return { text: "   " };
      },
    },
  };
  assert.equal(
    await new SessionTitleGenerator({ client: emptyClient }).generate(
      "Explain vector indexing",
    ),
    "Explain vector indexing",
  );
});

test("SessionTitleGenerator aborts and falls back on timeout", async () => {
  let aborted = false;

  const slowClient: TitleModelClient = {
    models: {
      generateContent(params) {
        params.config?.abortSignal?.addEventListener("abort", () => {
          aborted = true;
        });
        return new Promise(() => {
          // Never resolves
        });
      },
    },
  };

  const generator = new SessionTitleGenerator({
    client: slowClient,
    timeoutMs: 25,
  });

  const title = await generator.generate("Why did my document fail to parse?");

  assert.equal(aborted, true);
  assert.equal(title, "Why did my document fail to parse?");
});

test("persistGeneratedTitle writes only when unset and never throws on DB error", async () => {
  assert.equal(
    await persistGeneratedTitle(undefined, "sess-1", {
      async setTitleIfUnset() {
        throw new Error("should not be called");
      },
    }),
    undefined,
  );

  assert.equal(
    await persistGeneratedTitle(Promise.resolve("RAG Overview"), "sess-1", {
      async setTitleIfUnset(id, title) {
        assert.equal(id, "sess-1");
        assert.equal(title, "RAG Overview");
        return true;
      },
    }),
    "RAG Overview",
  );

  assert.equal(
    await persistGeneratedTitle(Promise.resolve("RAG Overview"), "sess-1", {
      async setTitleIfUnset() {
        return false;
      },
    }),
    undefined,
  );

  assert.equal(
    await persistGeneratedTitle(Promise.resolve("RAG Overview"), "sess-1", {
      async setTitleIfUnset() {
        throw new Error("DB unavailable");
      },
    }),
    undefined,
  );
});
