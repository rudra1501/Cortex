import type { ReactNode } from "react";

type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

type BadgeProps = {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
};

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-zinc-800/90 text-zinc-300 border-zinc-700/80",
  success: "bg-emerald-950/70 text-emerald-300 border-emerald-800/60",
  warning: "bg-amber-950/70 text-amber-300 border-amber-800/60",
  danger: "bg-red-950/70 text-red-300 border-red-800/60",
  info: "bg-blue-950/70 text-blue-300 border-blue-800/60",
};

export function Badge({ tone = "neutral", children, className = "" }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
