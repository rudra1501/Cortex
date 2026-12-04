import { apiFetch, ApiError } from "./api";
import type { RetrievalConfig, UpdateRetrievalConfigPayload } from "./types";

let inflightConfigPromise: Promise<RetrievalConfig> | null = null;

export function getOrCreateRetrievalConfig(): Promise<RetrievalConfig> {
  if (inflightConfigPromise) {
    return inflightConfigPromise;
  }

  inflightConfigPromise = (async () => {
    try {
      return await apiFetch<RetrievalConfig>("/retrieval-config", {
        method: "GET",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return apiFetch<RetrievalConfig>("/retrieval-config", {
          method: "POST",
        });
      }
      throw err;
    } finally {
      inflightConfigPromise = null;
    }
  })();

  return inflightConfigPromise;
}

export function updateRetrievalConfig(
  id: string,
  payload: UpdateRetrievalConfigPayload,
) {
  return apiFetch<RetrievalConfig>(`/retrieval-config/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}
