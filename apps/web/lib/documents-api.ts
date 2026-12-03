import { apiFetch } from "./api";
import type {
  DocumentItem,
  DocumentStatusResponse,
  UploadDocumentResponse,
} from "./types";

export function listDocuments() {
  return apiFetch<DocumentItem[]>("/documents", {
    method: "GET",
  });
}

export function uploadDocument(input: {
  file: File;
  title: string;
  description?: string;
}) {
  const formData = new FormData();
  // Append text fields before the file so @fastify/multipart populates file.fields.
  formData.append("title", input.title);
  if (input.description && input.description.trim().length > 0) {
    formData.append("description", input.description.trim());
  }
  formData.append("file", input.file);

  return apiFetch<UploadDocumentResponse>("/documents", {
    method: "POST",
    body: formData,
  });
}

export function getDocumentStatus(id: string) {
  return apiFetch<DocumentStatusResponse>(`/documents/${id}/status`, {
    method: "GET",
  });
}

export function updateDocument(
  id: string,
  payload: { title?: string; description?: string },
) {
  return apiFetch<DocumentItem>(`/documents/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function reprocessDocument(id: string) {
  return apiFetch<DocumentStatusResponse>(`/documents/${id}/reprocess`, {
    method: "POST",
  });
}

export function deleteDocument(id: string) {
  return apiFetch<void>(`/documents/${id}`, {
    method: "DELETE",
  });
}
