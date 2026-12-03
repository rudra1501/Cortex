"use client";

import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UploadIcon } from "@/components/ui/icons";
import { ApiError } from "@/lib/api";
import { uploadDocument } from "@/lib/documents-api";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".md", ".txt"];

function isAllowedFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function defaultTitleFromFilename(filename: string): string {
  return filename.replace(/\.[^.]+$/, "").trim() || filename;
}

export function UploadDropzone({
  onUploaded,
}: {
  onUploaded: () => Promise<void> | void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function selectFile(candidate: File | null) {
    setError(null);
    if (!candidate) {
      return;
    }

    if (!isAllowedFile(candidate)) {
      setError("Unsupported file type. Upload a .pdf, .md, or .txt file.");
      return;
    }

    if (candidate.size > MAX_FILE_BYTES) {
      setError("File exceeds the 20 MB upload limit.");
      return;
    }

    setFile(candidate);
    if (!title.trim()) {
      setTitle(defaultTitleFromFilename(candidate.name));
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    selectFile(dropped);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!file) {
      setError("Please select a file to upload.");
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Document title is required.");
      return;
    }

    setSubmitting(true);
    try {
      await uploadDocument({
        file,
        title: trimmedTitle,
        description: description.trim() || undefined,
      });
      setFile(null);
      setTitle("");
      setDescription("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      await onUploaded();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to upload document. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-zinc-800 bg-[#111113] p-4"
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
          dragging
            ? "border-blue-500 bg-blue-950/20"
            : "border-zinc-700 bg-zinc-900/40 hover:border-zinc-600 hover:bg-zinc-900/70"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.md,.txt"
          className="hidden"
          onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
        />
        <UploadIcon className="mb-2 h-5 w-5 text-zinc-400" />
        {file ? (
          <div className="text-xs">
            <p className="font-medium text-zinc-100">{file.name}</p>
            <p className="mt-0.5 text-zinc-400">
              {(file.size / 1024).toFixed(1)} KB — click to choose another file
            </p>
          </div>
        ) : (
          <div className="text-xs">
            <p className="font-medium text-zinc-200">
              Drop a file here, or click to browse
            </p>
            <p className="mt-0.5 text-zinc-500">
              Supports PDF, Markdown (.md), and plain text (.txt) up to 20 MB
            </p>
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Input
          label="Title"
          placeholder="e.g. Incident Response Handbook"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        <Input
          label="Description (optional)"
          placeholder="Short note about this document"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-md border border-red-900/70 bg-red-950/60 px-3 py-2 text-xs text-red-300"
        >
          {error}
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <Button type="submit" loading={submitting} disabled={!file}>
          Upload document
        </Button>
      </div>
    </form>
  );
}
