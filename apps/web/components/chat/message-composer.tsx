"use client";

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { SendIcon, StopIcon } from "@/components/ui/icons";

export function MessageComposer({
  streaming,
  disabled,
  onSend,
  onStop,
}: {
  streaming: boolean;
  disabled?: boolean;
  onSend: (question: string) => Promise<void> | void;
  onStop: () => void;
}) {
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  function resizeTextarea() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  async function submitQuestion() {
    const trimmed = text.trim();
    if (!trimmed || streaming || disabled) {
      return;
    }
    setText("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    await onSend(trimmed);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submitQuestion();
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t border-zinc-800 bg-[#09090b] px-4 py-3 sm:px-6"
    >
      <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-xl border border-zinc-800 bg-[#111113] p-2 focus-within:border-blue-500/70">
        <textarea
          ref={textareaRef}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            resizeTextarea();
          }}
          onKeyDown={handleKeyDown}
          placeholder="Ask a question about your documents…"
          disabled={disabled}
          aria-label="Message"
          className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-50"
        />
        {streaming ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onStop}
            aria-label="Stop generating"
          >
            <StopIcon className="h-3.5 w-3.5" />
            <span>Stop</span>
          </Button>
        ) : (
          <Button
            type="submit"
            size="sm"
            disabled={!text.trim() || disabled}
            aria-label="Send message"
          >
            <SendIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Send</span>
          </Button>
        )}
      </div>
      <p className="mx-auto mt-1.5 max-w-3xl text-[11px] text-zinc-500">
        Press Enter to send, Shift+Enter for a new line.
      </p>
    </form>
  );
}
