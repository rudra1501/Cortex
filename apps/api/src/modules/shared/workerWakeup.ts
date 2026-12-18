const WAKE_THROTTLE_MS = 3 * 60 * 1000;

let lastWakeAttemptAt = 0;

export type WakeWorkerOptions = {
  nowMs?: number;
  fetchFn?: typeof fetch;
  healthUrl?: string | undefined;
};

/**
 * Triggers a non-blocking, throttled HTTP GET to `WORKER_HEALTH_URL` so a
 * sleeping free-tier worker web service begins booting in the background.
 */
export function wakeWorker(options: WakeWorkerOptions = {}): boolean {
  const url = (options.healthUrl ?? process.env.WORKER_HEALTH_URL)?.trim();

  if (!url) {
    return false;
  }

  const now = options.nowMs ?? Date.now();
  if (lastWakeAttemptAt > 0 && now - lastWakeAttemptAt < WAKE_THROTTLE_MS) {
    return false;
  }

  lastWakeAttemptAt = now;
  const fetchImpl = options.fetchFn ?? fetch;

  void fetchImpl(url, {
    method: "GET",
    signal: AbortSignal.timeout(60_000),
  }).catch(() => {});

  return true;
}

export function resetWorkerWakeupForTests(): void {
  lastWakeAttemptAt = 0;
}
