import Link from "next/link";
import { Chip } from "@/components/ui";
import type { ChipKind } from "@/components/ui";
import type { WeekRow } from "@/lib/afwikkeling";
import { dayDate } from "@/lib/format";

export interface BedenktijdQuestion { dealId: string; address: string }

const TONE: Record<WeekRow["tone"], { kind: ChipKind; label: string }> = {
  red: { kind: "risk", label: "Actie nodig" }, amber: { kind: "deadline", label: "Binnen 5 werkdagen" }, green: { kind: "done", label: "Op schema" },
};

/** A5: one line per deal with something to settle this week. Every row opens the missing step in the deal. */
export default function AfwikkelingWeek({ rows, questions }: { rows: WeekRow[]; questions: BedenktijdQuestion[] }) {
  return (
    <section aria-labelledby="afw-titel" className="rounded-lg border border-line bg-surface px-4 py-4 md:px-5" data-testid="afwikkeling-week">
      <h2 id="afw-titel" className="mb-2 text-[14px] font-semibold text-ink">Afwikkeling deze week</h2>
      {rows.length === 0 && questions.length === 0 ? (
        <p className="py-3 text-[13px] text-ink-muted">Niets te regelen deze week.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {questions.map((q) => (
            <li key={`q-${q.dealId}`} className="border-b border-line last:border-b-0">
              <Link href={`/dashboard/${q.dealId}?section=afwikkeling`} className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-2.5 hover:bg-surface-sunken">
                <Chip kind="risk">Vraag</Chip>
                <span className="min-w-0 flex-1 text-[13px] text-ink">Is er een ontbinding binnengekomen voor {q.address}?</span>
              </Link>
            </li>
          ))}
          {rows.map((r) => (
            <li key={r.dealId} className="border-b border-line last:border-b-0" data-testid="afwikkeling-row" data-tone={r.tone}>
              <Link href={`/dashboard/${r.dealId}?section=afwikkeling`} className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-2.5 hover:bg-surface-sunken">
                <Chip kind={TONE[r.tone].kind}>{TONE[r.tone].label}</Chip>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-ink">{r.address}</span>
                  <span className="block truncate text-[12px] text-ink-muted">{r.title}</span>
                </span>
                <span className="num whitespace-nowrap text-[12px] text-ink-muted">{dayDate(r.date)}, {r.detail}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
