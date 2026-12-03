"use client";

import { useState } from "react";
import { ChevronDownIcon, DocumentIcon } from "@/components/ui/icons";
import type { ContextSource } from "@/lib/types";

export function SourcesPanel({ sources }: { sources: ContextSource[] }) {
  const [open, setOpen] = useState(false);

  if (sources.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 border-t border-zinc-800/80 pt-2.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-200"
        aria-expanded={open}
      >
        <DocumentIcon className="h-3.5 w-3.5" />
        <span>Sources ({sources.length})</span>
        <ChevronDownIcon
          className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="mt-2.5 flex flex-col gap-2">
          {sources.map((source, idx) => (
            <div
              key={`${source.chunkId}-${idx}`}
              className="rounded-md border border-zinc-800 bg-zinc-950/70 p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-zinc-200">
                  [{idx + 1}] {source.documentTitle}
                </span>
                <span className="font-mono text-zinc-400">
                  Chunk #{source.chunkIndex} · Score{" "}
                  {Number.isFinite(source.similarity)
                    ? source.similarity.toFixed(3)
                    : "—"}
                </span>
              </div>
              <p className="mt-1.5 line-clamp-4 whitespace-pre-wrap text-xs leading-relaxed text-zinc-400">
                {source.content}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
