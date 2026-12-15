import type { ReactNode } from "react";
import { cx } from "@/lib/format";

export type ChipKind = "deadline" | "risk" | "done" | "info" | "neutral";

const KIND: Record<ChipKind, string> = {
  deadline: "bg-deadline-tint text-deadline",
  risk: "bg-risk-tint text-risk",
  done: "bg-done-tint text-done",
  info: "bg-petrol-tint text-petrol",
  neutral: "bg-surface-sunken text-ink-muted",
};

/**
 * A flat status chip. deadline = due within 3 working days, risk = overdue or blocked,
 * done = completed step (not a legal milestone), info = neutral information.
 * Always contains words: colour is never the only signal.
 */
export function Chip({ kind = "info", children, icon, className, title }: { kind?: ChipKind; children: ReactNode; icon?: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-medium leading-4 whitespace-nowrap", KIND[kind], className)}>
      {icon}
      {children}
    </span>
  );
}
