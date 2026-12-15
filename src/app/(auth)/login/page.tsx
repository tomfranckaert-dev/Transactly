"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code === "demo_unavailable") setError("De demo is tijdelijk niet beschikbaar. Probeer het later opnieuw.");
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) { setError(error.message); setLoading(false); return; }
    router.push("/dashboard");
    router.refresh();
  }

  const inp: React.CSSProperties = { width: "100%", background: "var(--surface-sunken)", border: "1px solid var(--line)", borderRadius: "8px", padding: "10px 12px", fontSize: "13px", color: "var(--ink)", outline: "none", boxSizing: "border-box", fontFamily: "inherit" };
  const lbl: React.CSSProperties = { display: "block", fontSize: "13px", fontWeight: "500", color: "var(--ink)", marginBottom: "6px" };

  return (
    <div className="min-h-[100vh] bg-surface-sunken flex items-center justify-center p-[24px]">
      <div className="w-full max-w-[380px]">
        {/* Logo */}
        <div className="text-center mb-[32px]">
          <div className="w-[48px] h-[48px] rounded-lg bg-petrol flex items-center justify-center text-on-petrol font-bold text-[22px] mt-0 mx-auto mb-[12px]">T</div>
          <h1 className="text-[20px] font-bold text-ink tracking-[-0.5px] mt-0 mx-0 mb-[4px]">Welkom terug</h1>
          <p className="text-[13px] text-ink-muted m-0">Log in op je Transactly account</p>
        </div>

        {/* Card */}
        <div className="bg-surface border border-line rounded-lg p-[24px]">
          {error && (
            <div className="bg-risk-tint border border-risk-tint rounded-lg py-[10px] px-[12px] text-[13px] text-risk mb-[16px]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="mb-[14px]">
              <label style={lbl}>E-mailadres</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={inp} placeholder="jij@voorbeeld.nl" />
            </div>
            <div className="mb-[20px]">
              <label style={lbl}>Wachtwoord</label>
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} style={inp} placeholder="••••••••" />
            </div>
            <button type="submit" disabled={loading} className="w-full bg-petrol text-on-petrol border-0 rounded-lg py-[10px] px-[14px] text-[13px] font-semibold cursor-pointer" style={{ opacity: loading ? 0.6 : 1 }}>
              {loading ? "Inloggen…" : "Inloggen"}
            </button>
          </form>
        </div>

        {/* One-click demo: signs in server-side as the shared demo user, no typing needed. */}
        <form action="/api/demo-login" method="post" className="mt-[12px]">
          <button type="submit" className="w-full bg-petrol-tint text-petrol border border-line rounded-lg py-[10px] px-[14px] text-[13px] font-semibold cursor-pointer">
            Probeer de demo
          </button>
          <p className="text-center text-[11px] text-ink-muted mt-[6px] mx-0 mb-0">Geen account nodig · fictieve gegevens</p>
        </form>

        <p className="text-center text-[13px] text-ink-muted mt-[16px]">
          Nog geen account?{" "}
          <Link href="/signup" style={{ color: "var(--petrol)", fontWeight: "600", textDecoration: "none" }}>Registreren</Link>
        </p>
      </div>
    </div>
  );
}
