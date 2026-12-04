"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import {
  getOrCreateRetrievalConfig,
  updateRetrievalConfig,
} from "@/lib/settings-api";
import type { RetrievalConfig, RetrievalStrategy } from "@/lib/types";

const STRATEGIES: {
  value: RetrievalStrategy;
  label: string;
}[] = [
  { value: "VECTOR", label: "Vector" },
  { value: "FTS", label: "Full-Text" },
  { value: "HYBRID", label: "Hybrid (RRF)" },
];

type FormState = {
  chunkSize: string;
  chunkOverlap: string;
  topK: string;
  similarityThreshold: string;
  retrievalStrategy: RetrievalStrategy;
  enableReranking: boolean;
  rerankCandidateK: string;
};

function toFormState(config: RetrievalConfig): FormState {
  return {
    chunkSize: String(config.chunkSize),
    chunkOverlap: String(config.chunkOverlap),
    topK: String(config.topK),
    similarityThreshold: String(config.similarityThreshold),
    retrievalStrategy: config.retrievalStrategy,
    enableReranking: config.enableReranking,
    rerankCandidateK: String(config.rerankCandidateK),
  };
}

export default function SettingsPage() {
  const { pushToast } = useToast();
  const [config, setConfig] = useState<RetrievalConfig | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function reloadConfig() {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getOrCreateRetrievalConfig();
      setConfig(data);
      setForm(toFormState(data));
    } catch (err) {
      setLoadError(
        err instanceof ApiError
          ? err.message
          : "Failed to load retrieval settings.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      try {
        const data = await getOrCreateRetrievalConfig();
        if (!cancelled) {
          setConfig(data);
          setForm(toFormState(data));
          setLoadError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof ApiError
              ? err.message
              : "Failed to load retrieval settings.",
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

  const validationError = useMemo(() => {
    if (!form) return null;

    const chunkSize = Number(form.chunkSize);
    const chunkOverlap = Number(form.chunkOverlap);
    const topK = Number(form.topK);
    const threshold = Number(form.similarityThreshold);
    const candidateK = Number(form.rerankCandidateK);

    if (!Number.isInteger(chunkSize) || chunkSize < 1) {
      return "Chunk size must be a whole number of at least 1.";
    }
    if (!Number.isInteger(chunkOverlap) || chunkOverlap < 0) {
      return "Chunk overlap must be a whole number of 0 or greater.";
    }
    if (chunkOverlap >= chunkSize) {
      return "Chunk overlap must be strictly less than chunk size.";
    }
    if (!Number.isInteger(topK) || topK < 1) {
      return "Top-K must be a whole number of at least 1.";
    }
    if (Number.isNaN(threshold) || threshold < 0 || threshold > 1) {
      return "Similarity threshold must be between 0.0 and 1.0.";
    }
    if (
      !Number.isInteger(candidateK) ||
      candidateK < 1 ||
      candidateK > 30
    ) {
      return "Rerank candidate pool (K) must be a whole number between 1 and 30.";
    }
    if (form.enableReranking && candidateK < topK) {
      return "Rerank candidate pool (K) must be greater than or equal to Top-K when reranking is enabled.";
    }

    return null;
  }, [form]);

  const isDirty = useMemo(() => {
    if (!config || !form) return false;
    const baseline = toFormState(config);
    return (
      baseline.chunkSize !== form.chunkSize ||
      baseline.chunkOverlap !== form.chunkOverlap ||
      baseline.topK !== form.topK ||
      baseline.similarityThreshold !== form.similarityThreshold ||
      baseline.retrievalStrategy !== form.retrievalStrategy ||
      baseline.enableReranking !== form.enableReranking ||
      baseline.rerankCandidateK !== form.rerankCandidateK
    );
  }, [config, form]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!config || !form || validationError) return;

    setSaving(true);
    try {
      const updated = await updateRetrievalConfig(config.id, {
        chunkSize: Number(form.chunkSize),
        chunkOverlap: Number(form.chunkOverlap),
        topK: Number(form.topK),
        similarityThreshold: Number(form.similarityThreshold),
        retrievalStrategy: form.retrievalStrategy,
        enableReranking: form.enableReranking,
        rerankCandidateK: Number(form.rerankCandidateK),
      });
      setConfig(updated);
      setForm(toFormState(updated));
      pushToast("Retrieval settings saved.", "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError
          ? err.message
          : "Failed to save retrieval settings.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center gap-7 px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex items-center justify-between gap-4 border-b border-zinc-800 pb-4">
        <h1 className="text-base font-semibold text-zinc-100">
          Retrieval Settings
        </h1>
        {config && (
          <Badge tone="neutral">Embedding: {config.embeddingStrategy}</Badge>
        )}
      </div>

      {loading ? (
        <div className="flex flex-col gap-5">
          <div className="h-28 animate-pulse rounded-md bg-[#111113]" />
          <div className="h-44 animate-pulse rounded-md bg-[#111113]" />
        </div>
      ) : loadError || !form || !config ? (
        <div className="flex items-center justify-between rounded-md border border-red-900/60 bg-red-950/40 p-3 text-xs text-red-300">
          <span>{loadError ?? "Unable to load configuration."}</span>
          <Button variant="secondary" size="sm" onClick={() => void reloadConfig()}>
            Retry
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate>
          {/* Chunking Section */}
          <section className="border-b border-zinc-800 pb-6">
            <div className="mb-4">
              <h2 className="text-sm font-medium text-zinc-100">Chunking</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Applies to new uploads and reprocessed documents.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Chunk size"
                type="number"
                min={1}
                step={50}
                value={form.chunkSize}
                onChange={(e) =>
                  setForm({ ...form, chunkSize: e.target.value })
                }
              />
              <Input
                label="Chunk overlap"
                type="number"
                min={0}
                step={25}
                value={form.chunkOverlap}
                onChange={(e) =>
                  setForm({ ...form, chunkOverlap: e.target.value })
                }
              />
            </div>
          </section>

          {/* Retrieval & Reranking Section */}
          <section className="border-b border-zinc-800 pb-6">
            <h2 className="mb-4 text-sm font-medium text-zinc-100">
              Retrieval &amp; Reranking
            </h2>

            <div className="flex flex-col gap-5">
              <div>
                <span className="mb-2 block text-xs font-medium text-zinc-300">
                  Retrieval strategy
                </span>
                <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-900 p-0.5">
                  {STRATEGIES.map((strategy) => {
                    const selected = form.retrievalStrategy === strategy.value;
                    return (
                      <button
                        key={strategy.value}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            retrievalStrategy: strategy.value,
                          })
                        }
                        className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                          selected
                            ? "bg-zinc-800 text-zinc-100"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {strategy.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Top-K"
                  type="number"
                  min={1}
                  step={1}
                  value={form.topK}
                  onChange={(e) => setForm({ ...form, topK: e.target.value })}
                />

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="similarity-threshold"
                      className="text-xs font-medium text-zinc-300"
                    >
                      Similarity threshold
                    </label>
                    <span className="font-mono text-xs text-zinc-300">
                      {Number(form.similarityThreshold || 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex h-9 items-center">
                    <input
                      id="similarity-threshold"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={form.similarityThreshold}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          similarityThreshold: e.target.value,
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-4 pt-1">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-zinc-200">
                      LLM Reranking
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      Re-rank retrieved candidates with Gemini.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.enableReranking}
                    aria-label="Enable LLM Reranking"
                    onClick={() =>
                      setForm({
                        ...form,
                        enableReranking: !form.enableReranking,
                      })
                    }
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                      form.enableReranking
                        ? "border-blue-500 bg-blue-600"
                        : "border-zinc-700 bg-zinc-800"
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        form.enableReranking ? "translate-x-4" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>

                {form.enableReranking && (
                  <div className="max-w-xs">
                    <Input
                      label="Candidate pool (1–30)"
                      type="number"
                      min={1}
                      max={30}
                      step={1}
                      value={form.rerankCandidateK}
                      onChange={(e) =>
                        setForm({ ...form, rerankCandidateK: e.target.value })
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          </section>

          {validationError && (
            <div
              role="alert"
              className="rounded-md border border-red-900/70 bg-red-950/60 px-3 py-2 text-xs text-red-300"
            >
              {validationError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!isDirty || saving}
              onClick={() => setForm(toFormState(config))}
            >
              Reset
            </Button>
            <Button
              type="submit"
              size="sm"
              loading={saving}
              disabled={!isDirty || validationError !== null}
            >
              Save changes
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
