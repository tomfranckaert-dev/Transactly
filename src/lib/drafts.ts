/**
 * Message drafts (templates). Nothing here sends anything: drafts are shown to the agent, who edits and
 * approves them; in demo mode even the approved e-mail is not sent (see /api/send-email).
 * Template first; the AI route may rewrite a draft later, but templates always work without an API key.
 */
import type { DealStage } from "@/types/database";

export interface DraftContext {
  recipient: "buyer" | "seller";
  recipientName: string;
  address: string;
  agentName: string;
  transferDate?: string | null;
}

export interface Draft {
  recipient: "buyer" | "seller";
  recipientName: string;
  subject: string;
  body: string;
  trigger: string;
}

const first = (name: string) => name.trim().split(/\s+/)[0] || "";
const nl = (iso?: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" }) : "");

const STAGE_TEXT: Record<DealStage, { buyer: string; seller: string } | null> = {
  lead: null,
  bezichtiging: { buyer: "Fijn dat u wilt komen kijken bij {a}. We plannen de bezichtiging in en sturen u een bevestiging.", seller: "Er is een bezichtiging gepland voor {a}. Ik houd u op de hoogte van de reacties." },
  bod: { buyer: "Uw bod op {a} is ontvangen. Ik koppel zo snel mogelijk terug met de reactie van de verkoper.", seller: "Er is een bod uitgebracht op {a}. Ik bel u om de voorwaarden en het vervolg door te nemen." },
  koopakte: { buyer: "We zijn het eens over {a}. De koopovereenkomst wordt opgesteld; u ontvangt hem ter ondertekening. Daarna gaat de bedenktijd van 3 werkdagen in.", seller: "We zijn het eens over {a}. De koopovereenkomst wordt opgesteld; u ontvangt hem ter ondertekening." },
  voorwaarden: { buyer: "De koopovereenkomst voor {a} is getekend. De komende weken lopen de voorbehouden (zoals financiering en bouwkundige keuring). Ik houd de deadlines in de gaten en laat het weten als ik iets van u nodig heb.", seller: "De koopovereenkomst voor {a} is getekend. De koper heeft nu enkele weken om de voorbehouden af te handelen. Ik houd u op de hoogte." },
  financiering: { buyer: "De voorbehouden voor {a} zijn afgehandeld. We werken nu naar de financiering toe; stuur uw hypotheekdocumenten zodra u ze heeft.", seller: "De voorbehouden voor {a} zijn afgehandeld. De koper rondt nu de financiering af." },
  overdracht: { buyer: "De financiering voor {a} is rond. De overdracht bij de notaris staat gepland{d}. Ik stuur u de checklist voor de oplevering.", seller: "Alles is geregeld voor {a}. De overdracht bij de notaris staat gepland{d}. Ik stuur u de checklist voor de oplevering." },
  gesloten: { buyer: "Gefeliciteerd met uw nieuwe woning aan {a}! Het was een plezier u te begeleiden.", seller: "De overdracht van {a} is afgerond. Bedankt voor het vertrouwen; het was een plezier u te begeleiden." },
};

/** Short update for buyer or seller after a stage change; null when the stage needs no message (lead). */
export function stageUpdateDraft(stage: DealStage, ctx: DraftContext): Draft | null {
  const t = STAGE_TEXT[stage]?.[ctx.recipient];
  if (!t) return null;
  const when = ctx.transferDate ? ` op ${nl(ctx.transferDate)}` : "";
  const body = `Beste ${first(ctx.recipientName) || "relatie"},\n\n${t.replace("{a}", ctx.address).replace("{d}", when)}\n\nMet vriendelijke groet,\n${ctx.agentName}`;
  return { recipient: ctx.recipient, recipientName: ctx.recipientName, subject: `Update ${ctx.address}`, body, trigger: `Fase-update ${ctx.recipient === "buyer" ? "koper" : "verkoper"}` };
}

export function documentReminderDraft(ctx: DraftContext, missing: string[], portalUrl?: string): Draft | null {
  if (missing.length === 0) return null;
  const list = missing.map((m) => `- ${m}`).join("\n");
  const body = `Beste ${first(ctx.recipientName) || "relatie"},\n\nVoor ${ctx.address} missen we nog de volgende documenten:\n${list}\n\n${portalUrl ? `U kunt ze bij mij aanleveren via ${portalUrl} of per e-mail.` : "Wilt u ze per e-mail aan mij sturen?"}\n\nMet vriendelijke groet,\n${ctx.agentName}`;
  return { recipient: ctx.recipient, recipientName: ctx.recipientName, subject: `Documenten ${ctx.address}`, body, trigger: "Documentherinnering" };
}

export function deadlineReminderDraft(ctx: DraftContext, label: string, dateISO: string): Draft {
  return {
    recipient: ctx.recipient, recipientName: ctx.recipientName, subject: `Herinnering: ${label}`, trigger: "Deadline-herinnering",
    body: `Beste ${first(ctx.recipientName) || "relatie"},\n\nEen korte herinnering: voor ${ctx.address} loopt "${label}" op ${nl(dateISO)} af. Laat het me weten als u hulp nodig heeft of als er iets in de weg zit.\n\nMet vriendelijke groet,\n${ctx.agentName}`,
  };
}

export function viewingFeedbackDraft(ctx: DraftContext): Draft {
  return {
    recipient: ctx.recipient, recipientName: ctx.recipientName, subject: `Uw bezichtiging van ${ctx.address}`, trigger: "Feedbackverzoek bezichtiging",
    body: `Beste ${first(ctx.recipientName) || "bezoeker"},\n\nBedankt voor uw bezichtiging van ${ctx.address}. Wat vond u ervan? Een korte reactie helpt mij om u goed te adviseren en de verkoper bij te praten. Past de woning bij uw wensen, en wat zou u anders willen zien?\n\nMet vriendelijke groet,\n${ctx.agentName}`,
  };
}
