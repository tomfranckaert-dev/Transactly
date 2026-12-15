import { NextResponse } from "next/server";
import { normaliseQuery, parseSuggest, suggestUrl } from "@/lib/address";

// Address autocomplete backed by PDOK Locatieserver (public BAG data, no key).
// Server-side proxy: one place for validation, timeouts and caching.
export async function GET(request: Request) {
  const q = normaliseQuery(new URL(request.url).searchParams.get("q"));
  if (!q) return NextResponse.json({ suggestions: [] });

  try {
    const res = await fetch(suggestUrl(q), {
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 86400 },
    });
    if (!res.ok) {
      console.error(`address/suggest: PDOK answered ${res.status}`);
      return NextResponse.json({ suggestions: [], error: "Adresservice niet bereikbaar" }, { status: 502 });
    }
    return NextResponse.json(
      { suggestions: parseSuggest(await res.json()) },
      { headers: { "Cache-Control": "public, max-age=3600" } },
    );
  } catch (err) {
    console.error("address/suggest failed", err);
    return NextResponse.json({ suggestions: [], error: "Adresservice niet bereikbaar" }, { status: 502 });
  }
}
