import { test } from "node:test";
import assert from "node:assert/strict";

import { getParser } from "./parser.factory.ts";
import { MarkdownParser } from "./markdown.parser.ts";
import { PdfParser } from "./pdf.parser.ts";

test("PF-1: returns MarkdownParser for text/markdown and text/plain", async () => {
  const mdParser = getParser("text/markdown");
  const txtParser = getParser("text/plain");

  assert.ok(mdParser instanceof MarkdownParser);
  assert.ok(txtParser instanceof MarkdownParser);

  const parsed = await mdParser.parse(Buffer.from("# Hello\nWorld", "utf-8"));
  assert.equal(parsed, "# Hello\nWorld");
});

test("PF-2: returns PdfParser for application/pdf", () => {
  const pdfParser = getParser("application/pdf");
  assert.ok(pdfParser instanceof PdfParser);
});

test("PF-3: throws for unsupported MIME types", () => {
  assert.throws(
    () => getParser("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    /Unsupported MIME type/,
  );
});
