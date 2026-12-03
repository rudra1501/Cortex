"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditIcon, RefreshIcon, TrashIcon } from "@/components/ui/icons";
import type { DocumentItem, DocumentStatus } from "@/lib/types";

const STATUS_BADGE: Record<
  DocumentStatus,
  { label: string; tone: "warning" | "info" | "success" | "danger" }
> = {
  PENDING: { label: "Pending", tone: "warning" },
  PROCESSING: { label: "Processing", tone: "info" },
  READY: { label: "Ready", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
};

function formatMimeType(mimeType?: string): string {
  if (!mimeType) return "";
  if (mimeType === "application/pdf") return "PDF";
  if (mimeType === "text/markdown") return "MD";
  if (mimeType === "text/plain") return "TXT";
  return mimeType;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export function DocumentRow({
  doc,
  onUpdate,
  onReprocess,
  onDelete,
}: {
  doc: DocumentItem;
  onUpdate: (
    id: string,
    payload: { title: string; description?: string },
  ) => Promise<void>;
  onReprocess: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editTitle, setEditTitle] = useState(doc.title);
  const [editDescription, setEditDescription] = useState(doc.description ?? "");

  const statusMeta = STATUS_BADGE[doc.status];
  const isActive = doc.status === "PENDING" || doc.status === "PROCESSING";
  const typeLabel = formatMimeType(doc.mimeType);

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = editTitle.trim();
    if (!trimmed) return;

    setBusy(true);
    try {
      await onUpdate(doc.id, {
        title: trimmed,
        description: editDescription.trim(),
      });
      setEditing(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleReprocess() {
    setBusy(true);
    try {
      await onReprocess(doc.id);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    try {
      await onDelete(doc.id);
    } finally {
      setBusy(false);
      setConfirmingDelete(false);
    }
  }

  if (editing) {
    return (
      <form
        onSubmit={handleSaveEdit}
        className="rounded-lg border border-zinc-700 bg-zinc-900/70 p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            required
          />
          <Input
            label="Description"
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
          />
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setEditing(false);
              setEditTitle(doc.title);
              setEditDescription(doc.description ?? "");
            }}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={busy}>
            Save
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-[#111113] p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate text-sm font-medium text-zinc-100">
            {doc.title}
          </h3>
          <Badge tone={statusMeta.tone}>
            {isActive && (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
            )}
            {statusMeta.label}
          </Badge>
          {typeLabel && <Badge tone="neutral">{typeLabel}</Badge>}
        </div>

        {doc.description && (
          <p className="mt-1 text-xs text-zinc-400">{doc.description}</p>
        )}

        {doc.status === "FAILED" && doc.errorMessage && (
          <p className="mt-1.5 text-xs text-red-400">
            Error: {doc.errorMessage}
          </p>
        )}

        <p className="mt-1.5 text-[11px] text-zinc-500">
          Added {formatDate(doc.createdAt)}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {confirmingDelete ? (
          <>
            <Button
              variant="danger"
              size="sm"
              loading={busy}
              onClick={handleDelete}
            >
              Confirm delete
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setConfirmingDelete(false)}
            >
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                setEditTitle(doc.title);
                setEditDescription(doc.description ?? "");
                setEditing(true);
              }}
              aria-label={`Edit ${doc.title}`}
              title="Edit metadata"
            >
              <EditIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Edit</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || isActive}
              onClick={handleReprocess}
              aria-label={`Reprocess ${doc.title}`}
              title="Reprocess document"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reprocess</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Delete ${doc.title}`}
              title="Delete document"
              className="text-red-400 hover:bg-red-950/50 hover:text-red-300"
            >
              <TrashIcon className="h-3.5 w-3.5" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
