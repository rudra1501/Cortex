"use client";

import { Button } from "@/components/ui/button";
import { CloseIcon, PlusIcon } from "@/components/ui/icons";
import type { ChatSession } from "@/lib/types";

function formatSessionTime(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

export function SessionSidebar({
  sessions,
  activeSessionId,
  loading,
  creating,
  onSelect,
  onCreate,
  onCloseMobile,
}: {
  sessions: ChatSession[];
  activeSessionId: string | null;
  loading: boolean;
  creating: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onCloseMobile?: () => void;
}) {
  return (
    <div className="flex h-full flex-col bg-[#0d0d10]">
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 p-3">
        <Button
          size="sm"
          variant="secondary"
          loading={creating}
          onClick={onCreate}
          className="w-full justify-start"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          New chat
        </Button>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sessions"
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 lg:hidden"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {loading ? (
          <div className="flex flex-col gap-1.5 p-1">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-10 animate-pulse rounded-md bg-zinc-900"
              />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-zinc-500">
            No conversations yet.
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            {sessions.map((session) => {
              const active = session.id === activeSessionId;
              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => {
                    onSelect(session.id);
                    onCloseMobile?.();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                    active
                      ? "bg-zinc-800 text-zinc-100 font-medium"
                      : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                  }`}
                >
                  <span className="truncate">
                    {session.title?.trim() || "Chat session"}
                  </span>
                  <span className="shrink-0 text-[10px] text-zinc-500">
                    {formatSessionTime(session.updatedAt)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
