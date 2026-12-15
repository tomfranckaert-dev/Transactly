import { cx } from "@/lib/format";

/** The only labels that get a stamp: completed legal milestones. */
export const STAMP_LABELS = ["Getekend", "Verkocht o.v.", "Bankgarantie binnen", "Overgedragen"] as const;
export type StampLabel = (typeof STAMP_LABELS)[number];

export function isStampLabel(label: string): label is StampLabel {
  return (STAMP_LABELS as readonly string[]).includes(label);
}

/** Outlined, uppercase, rotated -2deg. Keep it rare: legal milestones only. */
export function Stamp({ label, className }: { label: StampLabel; className?: string }) {
  return (
    <span
      className={cx(
        "inline-block -rotate-2 rounded-sm border-[1.5px] border-done px-2 py-[3px] text-[11px] font-bold uppercase leading-[14px] tracking-[0.06em] text-done whitespace-nowrap",
        className,
      )}
    >
      {label}
    </span>
  );
}
