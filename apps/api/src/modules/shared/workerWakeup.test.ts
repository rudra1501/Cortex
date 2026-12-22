import { test } from "node:test";
import assert from "node:assert/strict";
import {
  resetWorkerWakeupForTests,
  wakeWorker,
} from "./workerWakeup.ts";

test("wakeWorker is a no-op when WORKER_HEALTH_URL is unset", () => {
  resetWorkerWakeupForTests();
  let called = false;
  const original = process.env.WORKER_HEALTH_URL;
  delete process.env.WORKER_HEALTH_URL;

  try {
    const result = wakeWorker({
      fetchFn: (async () => {
        called = true;
        return new Response("ok");
      }) as typeof fetch,
    });
    assert.equal(result, false);
    assert.equal(called, false);
  } finally {
    if (original !== undefined) {
      process.env.WORKER_HEALTH_URL = original;
    }
  }
});

test("wakeWorker throttles repeated pings within 3 minutes and ignores fetch failures", async () => {
  resetWorkerWakeupForTests();
  const urls: string[] = [];

  const failingFetch = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    throw new Error("worker sleeping");
  }) as typeof fetch;

  assert.equal(
    wakeWorker({
      healthUrl: "https://worker.example.com/health",
      nowMs: 1_000,
      fetchFn: failingFetch,
    }),
    true,
  );
  assert.equal(
    wakeWorker({
      healthUrl: "https://worker.example.com/health",
      nowMs: 60_000,
      fetchFn: failingFetch,
    }),
    false,
  );
  assert.equal(
    wakeWorker({
      healthUrl: "https://worker.example.com/health",
      nowMs: 1_000 + 3 * 60 * 1000,
      fetchFn: failingFetch,
    }),
    true,
  );

  await Promise.resolve();
  assert.deepEqual(urls, [
    "https://worker.example.com/health",
    "https://worker.example.com/health",
  ]);
});
