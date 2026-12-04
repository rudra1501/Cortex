"use client";

import { useEffect, useRef } from "react";
import { MarkdownText } from "./markdown-text";
import { SourcesPanel } from "./sources-panel";
import type { ChatMessage } from "@/lib/types";

export function MessageList({
  messages,
  streamingMessageId,
}: {
  messages: ChatMessage[];
  streamingMessageId: string | null;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  function handleScroll() {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 80;
  }

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="flex-1 overflow-y-auto px-4 py-6 sm:px-6"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        {messages.map((message) => {
          const isUser = message.role === "USER";
          const isStreaming = message.id === streamingMessageId;

          if (isUser) {
            return (
              <div key={message.id} className="flex justify-end">
                <div className="max-w-[82%] rounded-lg bg-zinc-800/80 px-3.5 py-2 text-sm leading-relaxed text-zinc-100 whitespace-pre-wrap">
                  {message.content}
                </div>
              </div>
            );
          }

          return (
            <div key={message.id} className="py-1">
              {message.content.length === 0 && isStreaming ? (
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-400" />
                  <span>Thinking…</span>
                </div>
              ) : (
                <div>
                  <MarkdownText content={message.content} />
                  {isStreaming && (
                    <span
                      aria-hidden="true"
                      className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-zinc-400 align-middle"
                    />
                  )}
                </div>
              )}

              {message.sources && message.sources.length > 0 && (
                <SourcesPanel sources={message.sources} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
