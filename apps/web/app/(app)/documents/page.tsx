"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DocumentRow } from "@/components/documents/document-row";
import { UploadDropzone } from "@/components/documents/upload-dropzone";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import {
  deleteDocument,
  getDocumentStatus,
  listDocuments,
  reprocessDocument,
  updateDocument,
} from "@/lib/documents-api";
import type { DocumentItem } from "@/lib/types";

const POLL_INTERVAL_MS = 2500;

export default function DocumentsPage() {
  const { pushToast } = useToast();
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const fetchDocuments = useCallback(async () => {
    try {
      const items = await listDocuments();
      setDocuments(items);
      setError(null);
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : "Failed to load documents.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      try {
        const items = await listDocuments();
        if (!cancelled) {
          setDocuments(items);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError ? err.message : "Failed to load documents.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, []);

  const activeIds = useMemo(
    () =>
      documents
        .filter((d) => d.status === "PENDING" || d.status === "PROCESSING")
        .map((d) => d.id),
    [documents],
  );

  // Poll active documents until they settle to READY or FAILED.
  useEffect(() => {
    if (activeIds.length === 0) {
      return;
    }

    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }

      try {
        const statuses = await Promise.all(
          activeIds.map((id) => getDocumentStatus(id)),
        );
        if (cancelled) return;

        const statusMap = new Map(
          statuses.map((item) => [item.documentId, item.status]),
        );

        let settled = false;
        setDocuments((prev) =>
          prev.map((doc) => {
            const nextStatus = statusMap.get(doc.id);
            if (!nextStatus || nextStatus === doc.status) {
              return doc;
            }
            if (nextStatus === "READY" || nextStatus === "FAILED") {
              settled = true;
            }
            return { ...doc, status: nextStatus };
          }),
        );

        if (settled) {
          void fetchDocuments();
        }
      } catch {
        // Silent retry on next polling tick.
      }
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeIds, fetchDocuments]);

  async function handleUpdate(
    id: string,
    payload: { title: string; description?: string },
  ) {
    try {
      const updated = await updateDocument(id, payload);
      setDocuments((prev) => prev.map((d) => (d.id === id ? updated : d)));
      pushToast("Document updated.", "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.message : "Failed to update document.",
        "error",
      );
      throw err;
    }
  }

  async function handleReprocess(id: string) {
    try {
      const res = await reprocessDocument(id);
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === id ? { ...d, status: res.status, errorMessage: null } : d,
        ),
      );
      pushToast("Document queued for reprocessing.", "info");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.message : "Failed to reprocess document.",
        "error",
      );
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteDocument(id);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      pushToast("Document deleted.", "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.message : "Failed to delete document.",
        "error",
      );
    }
  }

  const filteredDocuments = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return documents;
    return documents.filter(
      (doc) =>
        doc.title.toLowerCase().includes(term) ||
        (doc.description ?? "").toLowerCase().includes(term),
    );
  }, [documents, query]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex items-center justify-between gap-4 border-b border-zinc-800 pb-4">
        <h1 className="text-base font-semibold text-zinc-100">Documents</h1>
        <span className="text-xs text-zinc-500">
          {documents.length} {documents.length === 1 ? "file" : "files"}
        </span>
      </div>

      <UploadDropzone
        onUploaded={async () => {
          pushToast("Document uploaded and queued for processing.", "success");
          await fetchDocuments();
        }}
      />

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-medium text-zinc-100">Library</h2>
          {documents.length > 0 && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter…"
              aria-label="Filter documents"
              className="h-8 w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none sm:w-52"
            />
          )}
        </div>

        {loading ? (
          <div className="divide-y divide-zinc-800/80 border-t border-zinc-800/80">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-16 animate-pulse py-3.5" />
            ))}
          </div>
        ) : error ? (
          <div className="flex items-center justify-between rounded-md border border-red-900/60 bg-red-950/40 p-3 text-xs text-red-300">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={() => void fetchDocuments()}>
              Retry
            </Button>
          </div>
        ) : documents.length === 0 ? (
          <EmptyState title="No documents uploaded yet." />
        ) : filteredDocuments.length === 0 ? (
          <EmptyState
            title="No matching documents."
            action={
              <Button variant="secondary" size="sm" onClick={() => setQuery("")}>
                Clear filter
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-zinc-800/80 border-t border-b border-zinc-800/80">
            {filteredDocuments.map((doc) => (
              <DocumentRow
                key={doc.id}
                doc={doc}
                onUpdate={handleUpdate}
                onReprocess={handleReprocess}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
