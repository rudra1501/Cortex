import { Fragment, type ReactNode } from "react";

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("`") && token.endsWith("`") && token.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-zinc-800/90 px-1.5 py-0.5 font-mono text-[12px] text-zinc-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith("**") && token.endsWith("**") && token.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-100">
          {token.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={idx}>{token}</Fragment>;
  });
}

function renderTextBlock(block: string, blockKey: string): ReactNode {
  const lines = block.split("\n");
  const nodes: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      const headingClass =
        level === 1
          ? "text-base font-semibold text-zinc-100"
          : level === 2
            ? "text-sm font-semibold text-zinc-100"
            : "text-sm font-medium text-zinc-200";
      nodes.push(
        <h4 key={`${blockKey}-h-${i}`} className={`mt-2 first:mt-0 ${headingClass}`}>
          {renderInline(content)}
        </h4>,
      );
      i += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ""));
        i += 1;
      }
      nodes.push(
        <ul
          key={`${blockKey}-ul-${i}`}
          className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-zinc-200"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      nodes.push(
        <ol
          key={`${blockKey}-ol-${i}`}
          className="list-decimal space-y-1 pl-5 text-sm leading-relaxed text-zinc-200"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^[-*]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i])
    ) {
      paragraphLines.push(lines[i]);
      i += 1;
    }

    nodes.push(
      <p
        key={`${blockKey}-p-${i}`}
        className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200"
      >
        {renderInline(paragraphLines.join("\n"))}
      </p>,
    );
  }

  return <Fragment key={blockKey}>{nodes}</Fragment>;
}

/**
 * Lightweight, dependency-free markdown renderer using React elements only.
 */
export function MarkdownText({ content }: { content: string }) {
  const segments = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="flex flex-col gap-2.5">
      {segments.map((segment, index) => {
        if (segment.startsWith("```") && segment.endsWith("```")) {
          const inner = segment.slice(3, -3);
          const firstNewline = inner.indexOf("\n");
          const code =
            firstNewline !== -1 ? inner.slice(firstNewline + 1) : inner;

          return (
            <pre
              key={`code-${index}`}
              className="overflow-x-auto rounded-md border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-200"
            >
              <code>{code.replace(/\n$/, "")}</code>
            </pre>
          );
        }

        if (!segment.trim()) {
          return null;
        }

        return renderTextBlock(segment, `text-${index}`);
      })}
    </div>
  );
}
