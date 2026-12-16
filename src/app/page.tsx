import Image from "next/image";
import Link from "next/link";

export default function Home() {
  return (
    <div className="text-ink">

      {/* NAVBAR */}
      <nav className="fixed top-0 left-0 right-0 z-[100] bg-surface border-b border-line py-0 px-[40px] h-[60px] flex items-center justify-between">
        <div className="flex items-center gap-[10px]">
          <Image src="/logo.png" alt="Transactly" width={32} height={32} style={{ objectFit: "contain" }} />
          <span className="text-[16px] font-bold text-ink">Transactly</span>
        </div>
        <div className="flex items-center gap-[10px]">
          <Link href="/login" style={{
            padding: "8px 18px", borderRadius: "8px", fontSize: "13px", fontWeight: "600",
            color: "var(--ink-muted)", border: "1px solid var(--line)", background: "transparent", textDecoration: "none",
          }}>Inloggen</Link>
          <Link href="/onboarding" style={{
            padding: "8px 18px", borderRadius: "8px", fontSize: "13px", fontWeight: "600",
            color: "var(--on-petrol)", background: "var(--petrol)", textDecoration: "none",
          }}>Gratis proberen</Link>
        </div>
      </nav>

      {/* HERO */}
      <section className="pt-[140px] pb-[80px] pl-[40px] pr-[40px] text-center bg-surface">
        <div className="inline-block py-[5px] px-[14px] rounded-full bg-petrol-tint text-petrol border border-line text-[12px] font-semibold mb-[24px]">
          Voor Nederlandse makelaars
        </div>

        <h1 className="text-[48px] font-bold text-ink tracking-[-1px] leading-[1.15] mt-0 mx-0 mb-[20px]">
          Van lead tot sleutel,<br />automatisch
        </h1>

        <p className="text-[18px] text-ink-muted max-w-[520px] mt-0 mx-auto mb-[32px] leading-[1.7]">
          Transactly automatiseert je vastgoedtransacties. WhatsApp follow-up,
          Wwft dossier, documenten en overdracht — allemaal in één platform.
        </p>

        <div className="flex gap-[12px] justify-center flex-wrap">
          <Link href="/onboarding" style={{
            padding: "14px 28px", borderRadius: "10px", fontSize: "15px", fontWeight: "700",
            color: "var(--on-petrol)", background: "var(--petrol)", textDecoration: "none", display: "inline-block",
          }}>Gratis 60 dagen proberen</Link>
          <form action="/api/demo-login" method="post" className="inline-block m-0">
            <button type="submit" className="py-[14px] px-[24px] rounded-lg text-[15px] font-semibold text-ink-muted border border-line bg-surface cursor-pointer">Bekijk demo</button>
          </form>
        </div>

        <p className="text-[11px] text-ink-muted mt-[12px]">
          Geen creditcard nodig · AVG compliant · Nederlandse servers
        </p>
      </section>

      {/* POSITIONING BANNER */}
      <section className="py-[32px] px-[40px] bg-ink">
        <div className="max-w-[680px] my-0 mx-auto text-center">
          <div className="text-[10px] text-ink-muted tracking-[2px] uppercase mb-[12px]">
            Belangrijk om te weten
          </div>
          <h2 className="text-[24px] font-bold text-on-petrol mt-0 mx-0 mb-[12px]">
            Transactly vervangt Realworks niet
          </h2>
          <p className="text-[15px] text-ink-muted leading-[1.7] m-0">
            Transactly is een automatiseringslaag bovenop Realworks. Je blijft gewoon werken
            in Realworks — Transactly zorgt voor alles wat er tussendoor gebeurt. WhatsApp follow-ups,
            Wwft risicoanalyse, voorwaarden bewaken en de overdracht afhandelen.
          </p>

          <div className="grid grid-cols-[1fr_1fr] gap-[16px] max-w-[560px] mt-[24px] mx-auto mb-0 text-left">
            {/* LEFT */}
            <div className="bg-ink rounded-lg p-[16px]">
              <div className="text-[10px] text-ink-muted uppercase tracking-[1px] mb-[10px]">Realworks doet</div>
              {[
                "CRM en contactbeheer",
                "Publiceren op Funda",
                "Koopovereenkomst opstellen",
                "Move.nl client portal",
                "Biedlogboek",
              ].map((item) => (
                <div key={item} className="text-[13px] text-ink-muted mb-[6px]">
                  <span className="text-done mr-[8px]">✓</span>{item}
                </div>
              ))}
            </div>

            {/* RIGHT */}
            <div className="bg-ink border border-petrol rounded-lg p-[16px]">
              <div className="text-[10px] text-petrol uppercase tracking-[1px] mb-[10px]">Transactly voegt toe</div>
              {[
                "WhatsApp automation",
                "Wwft risicobeoordeling",
                "Voorwaarden tracker",
                "Bezichtigingen + feedback",
                "Overdracht checklist",
                "AI document follow-up",
                "Verkoper weekrapport",
              ].map((item) => (
                <div key={item} className="text-[13px] text-ink-muted mb-[6px]">
                  <span className="text-petrol mr-[8px]">✓</span>{item}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="py-[60px] px-[40px] bg-surface-sunken">
        <h2 className="text-[28px] font-bold text-ink text-center mt-0 mx-0 mb-[40px]">
          Alles wat je nodig hebt
        </h2>

        <div className="grid grid-cols-[repeat(3,_1fr)] gap-[16px] max-w-[960px] my-0 mx-auto">
          {[
            { emoji: "", name: "Realworks koppeling", desc: "Automatisch deals en contacten synchroniseren" },
            { emoji: "", name: "WhatsApp automation", desc: "AI-gegenereerde berichten op het juiste moment" },
            { emoji: "", name: "Wwft compliant", desc: "Automatische identiteitscheck via Move.nl en risicoanalyse" },
            { emoji: "", name: "Documenten tracker", desc: "Altijd inzicht in welke documenten ondertekend zijn" },
            { emoji: "", name: "Voorwaarden bewaker", desc: "Nooit meer een deadline missen" },
            { emoji: "", name: "Overdracht module", desc: "Van meterstanden tot sleuteloverdracht" },
          ].map((f) => (
            <div key={f.name} className="bg-surface border border-line rounded-lg p-[24px]">
              <div className="text-[28px] mb-[12px]">{f.emoji}</div>
              <div className="text-[14px] font-bold text-ink">{f.name}</div>
              <div className="text-[13px] text-ink-muted mt-[4px] leading-[1.5]">{f.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* PRICING */}
      <section className="py-[60px] px-[40px] bg-surface">
        <h2 className="text-[28px] font-bold text-ink text-center mt-0 mx-0 mb-[40px]">
          Eenvoudige prijzen
        </h2>

        <div className="grid grid-cols-[repeat(3,_1fr)] gap-[16px] max-w-[800px] my-0 mx-auto">
          {/* STARTER */}
          <div className="border border-line rounded-lg py-[28px] px-[24px]">
            <div className="text-[13px] font-semibold text-ink-muted mb-[8px]">STARTER</div>
            <div className="text-[30px] font-bold text-ink">
              €199<span className="text-[14px] font-normal text-ink-muted">/mnd</span>
            </div>
            <div className="text-[12px] text-ink-muted mt-[4px] mb-[20px]">1 gebruiker · Tot 10 deals</div>
            <ul className="list-none p-0 mt-0 mx-0 mb-[24px] text-[13px] text-ink-muted leading-[2]">
              {["Pipeline", "Documenten", "Wwft", "WhatsApp"].map((f) => (
                <li key={f}>✓ {f}</li>
              ))}
            </ul>
            <Link href="/onboarding" style={{
              display: "block", textAlign: "center", padding: "11px", borderRadius: "8px",
              fontSize: "13px", fontWeight: "600", color: "var(--petrol)",
              border: "1px solid var(--petrol)", textDecoration: "none",
            }}>Probeer gratis</Link>
          </div>

          {/* PRO */}
          <div className="border-2 border-petrol rounded-lg py-[28px] px-[24px] relative">
            <div className="absolute top-[-12px] left-[50%] [transform:translateX(-50%)] bg-petrol text-on-petrol text-[11px] font-bold py-[4px] px-[12px] rounded-full">Meest gekozen</div>
            <div className="text-[13px] font-semibold text-petrol mb-[8px]">PRO</div>
            <div className="text-[30px] font-bold text-ink">
              €399<span className="text-[14px] font-normal text-ink-muted">/mnd</span>
            </div>
            <div className="text-[12px] text-ink-muted mt-[4px] mb-[20px]">1 gebruiker · Onbeperkte deals</div>
            <ul className="list-none p-0 mt-0 mx-0 mb-[24px] text-[13px] text-ink-muted leading-[2]">
              {["Pipeline", "Documenten", "Wwft", "WhatsApp", "Bezichtigingen", "Overdracht"].map((f) => (
                <li key={f}>✓ {f}</li>
              ))}
            </ul>
            <Link href="/onboarding" style={{
              display: "block", textAlign: "center", padding: "11px", borderRadius: "8px",
              fontSize: "13px", fontWeight: "700", color: "var(--on-petrol)",
              background: "var(--petrol)", textDecoration: "none",
            }}>Probeer gratis</Link>
          </div>

          {/* OFFICE */}
          <div className="border border-line rounded-lg py-[28px] px-[24px]">
            <div className="text-[13px] font-semibold text-ink-muted mb-[8px]">OFFICE</div>
            <div className="text-[30px] font-bold text-ink">
              €799<span className="text-[14px] font-normal text-ink-muted">/mnd</span>
            </div>
            <div className="text-[12px] text-ink-muted mt-[4px] mb-[20px]">Tot 5 gebruikers · Onbeperkte deals</div>
            <ul className="list-none p-0 mt-0 mx-0 mb-[24px] text-[13px] text-ink-muted leading-[2]">
              {["Pipeline", "Documenten", "Wwft", "WhatsApp", "Bezichtigingen", "Overdracht", "Team management"].map((f) => (
                <li key={f}>✓ {f}</li>
              ))}
            </ul>
            <Link href="/onboarding" style={{
              display: "block", textAlign: "center", padding: "11px", borderRadius: "8px",
              fontSize: "13px", fontWeight: "600", color: "var(--petrol)",
              border: "1px solid var(--petrol)", textDecoration: "none",
            }}>Probeer gratis</Link>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="p-[40px] border-t border-line flex items-center justify-between flex-wrap gap-[12px]">
        <div className="flex items-center gap-[8px]">
          <Image src="/logo.png" alt="Transactly" width={24} height={24} style={{ objectFit: "contain" }} />
          <span className="text-[12px] text-ink-muted">© 2025 Transactly.nl</span>
        </div>
        <div className="text-[12px] text-ink-muted">
          AVG compliant · Nederlandse servers · support@transactly.nl
        </div>
      </footer>

    </div>
  );
}
