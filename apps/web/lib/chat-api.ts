import { apiFetch, ApiError, authorizedFetch, extractErrorMessage } from "./api";
import type { ChatMessage, ChatSession, ChatStreamEvent } from "./types";

export function listChatSessions() {
  return apiFetch<ChatSession[]>("/chat/sessions", {
    method: "GET",
  });
}

export function createChatSession() {
  return apiFetch<ChatSession>("/chat/sessions", {
    method: "POST",
  });
}

export function getChatMessages(sessionId: string) {
  return apiFetch<ChatMessage[]>(`/chat/sessions/${sessionId}/messages`, {
    method: "GET",
  });
}

function dispatchSseFrame(
  rawFrame: string,
  onEvent: (event: ChatStreamEvent) => void,
) {
  const dataLines = rawFrame
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart());

  if (dataLines.length === 0) {
    return;
  }

  const payload = dataLines.join("\n").trim();
  if (!payload) {
    return;
  }

  try {
    const parsed = JSON.parse(payload) as ChatStreamEvent;
    onEvent(parsed);
  } catch {
    // Fallback if a plain text chunk is ever received.
    onEvent({ type: "delta", text: payload });
  }
}

export async function streamChatQuestion({
  sessionId,
  question,
  signal,
  onEvent,
}: {
  sessionId: string;
  question: string;
  signal?: AbortSignal;
  onEvent: (event: ChatStreamEvent) => void;
}) {
  const response = await authorizedFetch("/chat/stream", {
    method: "POST",
    body: JSON.stringify({ sessionId, question }),
    signal,
  });

  if (!response.ok) {
    const message = await extractErrorMessage(response);
    throw new ApiError(response.status, message);
  }

  if (!response.body) {
    throw new ApiError(500, "Streaming response body was empty.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

      let separatorIndex = buffer.indexOf("\n\n");
      while (separatorIndex !== -1) {
        const frame = buffer.slice(0, separatorIndex);
        buffer = buffer.slice(separatorIndex + 2);
        dispatchSseFrame(frame, onEvent);
        separatorIndex = buffer.indexOf("\n\n");
      }
    }

    buffer += decoder.decode().replace(/\r\n/g, "\n");
    if (buffer.trim().length > 0) {
      dispatchSseFrame(buffer, onEvent);
    }
  } finally {
    reader.releaseLock();
  }
}
