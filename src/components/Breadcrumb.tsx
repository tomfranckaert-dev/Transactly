import Link from "next/link";

export interface Crumb { label: string; href?: string }

/** "Overzicht / Pipeline / Fase: Bod". The last crumb is the current page and is not a link. */
export default function Breadcrumb({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Kruimelpad" className="min-w-0">
      <ol className="m-0 flex list-none flex-wrap items-center gap-1 p-0 text-[12px] text-ink-muted">
        {items.map((c, i) => (
          <li key={`${c.label}-${i}`} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden="true">/</span>}
            {c.href && i < items.length - 1 ? <Link href={c.href} className="text-petrol hover:underline">{c.label}</Link> : <span aria-current={i === items.length - 1 ? "page" : undefined} className="text-ink">{c.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
