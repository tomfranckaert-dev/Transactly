import { NextResponse } from "next/server";
import { isValidAddressId, lookupUrl, parseLookup } from "@/lib/address";

// Full address details (street, number, postcode, city, coordinates) for one PDOK suggestion id.
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!isValidAddressId(id)) {
    return NextResponse.json({ error: "Ongeldig adres-id" }, { status: 400 });
  }

  try {
    const res = await fetch(lookupUrl(id), {
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 86400 },
    });
    if (!res.ok) {
      console.error(`address/lookup: PDOK answered ${res.status}`);
      return NextResponse.json({ error: "Adresservice niet bereikbaar" }, { status: 502 });
    }
    const address = parseLookup(await res.json());
    if (!address) return NextResponse.json({ error: "Adres niet gevonden" }, { status: 404 });
    return NextResponse.json({ address }, { headers: { "Cache-Control": "public, max-age=86400" } });
  } catch (err) {
    console.error("address/lookup failed", err);
    return NextResponse.json({ error: "Adresservice niet bereikbaar" }, { status: 502 });
  }
}
