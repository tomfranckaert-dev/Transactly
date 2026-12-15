import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/lib/format";

type Props = {
  label: string;
  value: ReactNode;
  /** A sentence, not an arrow: "+12% t.o.v. november". */
  comparison?: ReactNode;
  /** Where the number comes from; shown on hover and to screen readers. */
  source: string;
  href?: string;
  /** Colour the number only when it is a signal. Money stays ink. */
  tone?: "ink" | "deadline" | "risk";
  badge?: ReactNode;
};

/** One number, one label, one comparison, its source on hover. Max four in a row. */
export function KpiTile({ label, value, comparison, source, href, tone = "ink", badge }: Props) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium leading-4 text-ink-muted">{label}</div>
        {badge}
      </div>
      <div
        className={cx(
          "num my-1.5 text-[28px] font-medium leading-8",
          tone === "deadline" ? "text-deadline" : tone === "risk" ? "text-risk" : "text-ink",
        )}
      >
        {value}
      </div>
      {comparison && <div className="text-xs font-medium leading-4 text-ink-muted">{comparison}</div>}
      <span className="sr-only">Bron: {source}</span>
    </>
  );
  const cls = "block min-w-0 rounded-lg border border-line bg-surface p-4";
  return href ? (
    <Link href={href} title={`Bron: ${source}`} className={cx(cls, "hover:border-line-strong")}>
      {body}
    </Link>
  ) : (
    <div title={`Bron: ${source}`} className={cls}>
      {body}
    </div>
  );
}
