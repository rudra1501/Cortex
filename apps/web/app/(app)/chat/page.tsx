"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessageComposer } from "@/components/chat/message-composer";
import { MessageList } from "@/components/chat/message-list";
import { SessionSidebar } from "@/components/chat/session-sidebar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ChatIcon, MenuIcon, PlusIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import {
  createChatSession,
  getChatMessages,
  listChatSessions,
  streamChatQuestion,
} from "@/lib/chat-api";
import { listDocuments } from "@/lib/documents-api";
import type { ChatMessage, ChatSession } from "@/lib/types";

export default function ChatPage() {
  const { pushToast } = useToast();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(
    null,
  );
  const [streamError, setStreamError] = useState<string | null>(null);
  const [hasReadyDocs, setHasReadyDocs] = useState<boolean | null>(null);
  const [sessionsOpen, setSessionsOpen] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      try {
        const [sessionList, docs] = await Promise.all([
          listChatSessions(),
          listDocuments().catch(() => null),
        ]);

        if (cancelled) return;

        setSessions(sessionList);
        if (docs !== null) {
          setHasReadyDocs(docs.some((d) => d.status === "READY"));
        }

        if (sessionList.length > 0) {
          const firstId = sessionList[0].id;
          setActiveSessionId(firstId);
          setMessagesLoading(true);
          try {
            const history = await getChatMessages(firstId);
            if (!cancelled) {
              setMessages(history);
            }
          } catch (err) {
            if (!cancelled) {
              pushToast(
                err instanceof ApiError
                  ? err.message
                  : "Failed to load chat history.",
                "error",
              );
            }
          } finally {
            if (!cancelled) {
              setMessagesLoading(false);
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          pushToast(
            err instanceof ApiError
              ? err.message
              : "Failed to load chat sessions.",
            "error",
          );
        }
      } finally {
        if (!cancelled) {
          setSessionsLoading(false);
        }
      }
    }

    void loadInitial();

    return () => {
      cancelled = true;
      abortControllerRef.current?.abort();
    };
  }, [pushToast]);

  async function handleSelectSession(sessionId: string) {
    if (streamingMessageId) {
      abortControllerRef.current?.abort();
      setStreamingMessageId(null);
    }
    setStreamError(null);
    setActiveSessionId(sessionId);
    setMessagesLoading(true);
    try {
      const history = await getChatMessages(sessionId);
      setMessages(history);
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.message : "Failed to load messages.",
        "error",
      );
    } finally {
      setMessagesLoading(false);
    }
  }

  async function handleCreateSession(): Promise<ChatSession | null> {
    setCreatingSession(true);
    setStreamError(null);
    try {
      const created = await createChatSession();
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created.id);
      setMessages([]);
      return created;
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.message : "Failed to create session.",
        "error",
      );
      return null;
    } finally {
      setCreatingSession(false);
    }
  }

  function handleStop() {
    abortControllerRef.current?.abort();
  }

  async function handleSend(question: string) {
    setStreamError(null);

    let targetSessionId = activeSessionId;
    if (!targetSessionId) {
      const created = await handleCreateSession();
      if (!created) return;
      targetSessionId = created.id;
    }

    const now = new Date().toISOString();
    const userMsgId = `user-${Date.now()}`;
    const assistantMsgId = `assistant-${Date.now() + 1}`;

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        sessionId: targetSessionId,
        role: "USER",
        content: question,
        createdAt: now,
      },
      {
        id: assistantMsgId,
        sessionId: targetSessionId,
        role: "ASSISTANT",
        content: "",
        createdAt: now,
        sources: [],
      },
    ]);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setStreamingMessageId(assistantMsgId);

    try {
      await streamChatQuestion({
        sessionId: targetSessionId,
        question,
        signal: controller.signal,
        onEvent(event) {
          if (event.type === "sources") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, sources: event.sources } : m,
              ),
            );
          } else if (event.type === "delta") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: m.content + event.text }
                  : m,
              ),
            );
          } else if (event.type === "error") {
            setStreamError(event.message);
          }
        },
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // User stopped generation intentionally; keep partial response intact.
      } else {
        const message =
          err instanceof ApiError
            ? err.message
            : "Streaming interrupted. Please try again.";
        setStreamError(message);
      }
    } finally {
      setStreamingMessageId(null);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }

  return (
    <div className="flex h-full min-h-0">
      {/* Collapsible desktop session sidebar (closed by default) */}
      {sessionsOpen && (
        <aside className="hidden w-60 shrink-0 border-r border-zinc-800 lg:block">
          <SessionSidebar
            sessions={sessions}
            activeSessionId={activeSessionId}
            loading={sessionsLoading}
            creating={creatingSession}
            onSelect={(id) => void handleSelectSession(id)}
            onCreate={() => void handleCreateSession()}
            onClose={() => setSessionsOpen(false)}
          />
        </aside>
      )}

      {/* Mobile session drawer */}
      {sessionsOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setSessionsOpen(false)}
          />
          <aside className="relative z-10 w-64 border-r border-zinc-800">
            <SessionSidebar
              sessions={sessions}
              activeSessionId={activeSessionId}
              loading={sessionsLoading}
              creating={creatingSession}
              onSelect={(id) => void handleSelectSession(id)}
              onCreate={() => void handleCreateSession()}
              onClose={() => setSessionsOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Active conversation pane */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-800 bg-[#0d0d10] px-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSessionsOpen((prev) => !prev)}
              aria-label="Toggle sessions"
              aria-expanded={sessionsOpen}
              className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <MenuIcon className="h-4 w-4" />
            </button>
            <h1 className="text-sm font-medium text-zinc-200">
              {sessions.find((s) => s.id === activeSessionId)?.title?.trim() ||
                "Chat"}
            </h1>
          </div>

          <Button
            size="sm"
            variant="ghost"
            loading={creatingSession}
            onClick={() => void handleCreateSession()}
          >
            <PlusIcon className="h-3.5 w-3.5" />
            New
          </Button>
        </div>

        {hasReadyDocs === false && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-900/50 bg-amber-950/30 px-4 py-2 text-xs text-amber-200">
            <span>
              No ready documents indexed yet. Upload and process a document to
              ground answers in your files.
            </span>
            <Link
              href="/documents"
              className="font-medium text-amber-300 underline underline-offset-2 hover:text-amber-100"
            >
              Go to Documents
            </Link>
          </div>
        )}

        {messagesLoading ? (
          <div className="flex flex-1 flex-col gap-4 px-6 py-8">
            <div className="ml-auto h-12 w-48 animate-pulse rounded-xl bg-zinc-900" />
            <div className="h-28 w-full max-w-2xl animate-pulse rounded-xl bg-[#111113]" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="w-full max-w-md">
              <EmptyState
                icon={<ChatIcon className="h-5 w-5" />}
                title="Start a conversation"
                description="Ask a question below. Cortex retrieves relevant document chunks and streams a grounded answer with sources."
              />
            </div>
          </div>
        ) : (
          <MessageList
            messages={messages}
            streamingMessageId={streamingMessageId}
          />
        )}

        {streamError && (
          <div
            role="alert"
            className="mx-auto mb-2 w-full max-w-3xl px-4 sm:px-6"
          >
            <div className="rounded-md border border-red-900/70 bg-red-950/60 px-3 py-2 text-xs text-red-300">
              {streamError}
            </div>
          </div>
        )}

        <MessageComposer
          streaming={streamingMessageId !== null}
          disabled={messagesLoading}
          onSend={handleSend}
          onStop={handleStop}
        />
      </div>
    </div>
  );
}
