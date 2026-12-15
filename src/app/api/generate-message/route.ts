import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isDemoUser } from "@/lib/demo";

// Fixed example texts for the shared demo user: no call to the AI provider, so a public demo cannot run up costs.
const DEMO_MESSAGES: Record<string, string> = {
  "daily-tip": "Bel vandaag eerst de dossiers waar een voorwaarde bijna verloopt; dat voorkomt de meeste vertraging.",
  "funda-tekst": "Voorbeeldtekst (demo): Ruime, licht gelegen woning in een rustige straat. Royale woonkamer met openslaande deuren naar een zonnige tuin, een moderne keuken en drie slaapkamers. Op loopafstand van winkels en openbaar vervoer. Neem contact op voor een bezichtiging.",
  default: "Hi! Leuk om je te spreken. Dit is een voorbeeldbericht in de demo: in de echte app schrijft de AI hier een persoonlijk bericht. Groet, je makelaar.",
};

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const body = await req.json();
  if (isDemoUser(user)) {
    return NextResponse.json({ message: DEMO_MESSAGES[body?.type as string] ?? DEMO_MESSAGES.default, demo: true });
  }
  const { dealAddress, dealCity, recipientName, triggerEvent, agentName, type } = body;

  let content = [
    agentName ? `Je bent makelaar ${agentName}.` : null,
    dealAddress ? `Woning: ${dealAddress}${dealCity ? ' in ' + dealCity : ''}.` : null,
    recipientName ? `Ontvanger: ${recipientName}.` : null,
    triggerEvent ? `Context: ${triggerEvent}.` : null,
    'Schrijf een kort vriendelijk WhatsApp bericht in het Nederlands. Maximaal 3 zinnen.'
  ].filter(Boolean).join(' ')

  if (type === 'daily-tip') {
    content = 'Je bent een ervaren Nederlandse makelaar. Geef één concrete tip voor vandaag. Maximaal 2 zinnen. Direct en praktisch.'
  }

  if (type === 'funda-tekst') {
    content = [
      'Schrijf een professionele Funda aanbiedingstekst in het Nederlands.',
      dealAddress ? `Woning: ${dealAddress}${dealCity ? ' in ' + dealCity : ''}.` : null,
      body.propertyType ? `Type: ${body.propertyType}.` : null,
      body.price ? `Prijs: ${body.price}.` : null,
      body.highlights ? `Highlights: ${body.highlights}.` : null,
      body.details ? `Bijzonderheden: ${body.details}.` : null,
      body.tone ? `Tone of voice: ${body.tone}.` : null,
      body.length ? `Lengte: ${body.length} woorden.` : 'Lengte: 350 woorden.',
      'Structuur: korte intro, indeling per verdieping/ruimte, tuin/buitenruimte, bijzonderheden bullet lijst, afsluitende zin.',
      'Geen aanhalingstekens. Geen markdown. Alleen platte tekst.',
    ].filter(Boolean).join(' ')
  }

  if (!content) {
    return NextResponse.json({ message: 'Goedemorgen! Veel succes vandaag.' })
  }

  const isFunda = type === 'funda-tekst';

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: isFunda ? 1500 : 300,
      messages: [{ role: "user", content }],
    }),
  });

  const data = await response.json();
  const message = data.content?.[0]?.text ?? "";
  return NextResponse.json({ message });
}
