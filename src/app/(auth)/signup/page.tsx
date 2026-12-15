"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { welcomeEmail } from "@/lib/email-templates";

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { data: signUpData, error } = await supabase.auth.signUp({ email, password });
    if (error) { setError(error.message); setLoading(false); return; }
    if (signUpData.user) {
      await supabase.from("agents").upsert(
        { id: signUpData.user.id, email },
        { onConflict: "id", ignoreDuplicates: true }
      );
    }
    const agentName = email.split("@")[0];
    fetch("/api/send-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: email, subject: "Welkom bij Transactly!", html: welcomeEmail(agentName) }),
    }).catch(() => {});
    setDone(true);
  }

  const inp: React.CSSProperties = { width: "100%", background: "var(--surface-sunken)", border: "1px solid var(--line)", borderRadius: "8px", padding: "10px 12px", fontSize: "13px", color: "var(--ink)", outline: "none", boxSizing: "border-box", fontFamily: "inherit" };
  const lbl: React.CSSProperties = { display: "block", fontSize: "13px", fontWeight: "500", color: "var(--ink)", marginBottom: "6px" };

  if (done) {
    return (
      <div className="min-h-[100vh] bg-surface-sunken flex items-center justify-center">
        <div className="text-center">
          <div className="w-[48px] h-[48px] rounded-lg bg-petrol flex items-center justify-center text-on-petrol font-bold text-[22px] mt-0 mx-auto mb-[16px]">T</div>
          <h2 className="text-[20px] font-bold text-ink mt-0 mx-0 mb-[8px]">Controleer je e-mail</h2>
          <p className="text-[13px] text-ink-muted mt-0 mx-0 mb-[16px]">We hebben een bevestigingslink gestuurd naar <strong>{email}</strong>.</p>
          <Link href="/login" style={{ color: "var(--petrol)", fontSize: "13px", fontWeight: "600", textDecoration: "none" }}>Terug naar inloggen</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100vh] bg-surface-sunken flex items-center justify-center p-[24px]">
      <div className="w-full max-w-[380px]">
        <div className="text-center mb-[32px]">
          <div className="w-[48px] h-[48px] rounded-lg bg-petrol flex items-center justify-center text-on-petrol font-bold text-[22px] mt-0 mx-auto mb-[12px]">T</div>
          <h1 className="text-[20px] font-bold text-ink tracking-[-0.5px] mt-0 mx-0 mb-[4px]">Account aanmaken</h1>
          <p className="text-[13px] text-ink-muted m-0">Begin met het beheren van je pipeline</p>
        </div>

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
              <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} style={inp} placeholder="Min. 8 tekens" />
            </div>
            <button type="submit" disabled={loading} className="w-full bg-petrol text-on-petrol border-0 rounded-lg py-[10px] px-[14px] text-[13px] font-semibold cursor-pointer" style={{ opacity: loading ? 0.6 : 1 }}>
              {loading ? "Aanmaken…" : "Account aanmaken"}
            </button>
          </form>
        </div>

        <p className="text-center text-[13px] text-ink-muted mt-[16px]">
          Al een account?{" "}
          <Link href="/login" style={{ color: "var(--petrol)", fontWeight: "600", textDecoration: "none" }}>Inloggen</Link>
        </p>
      </div>
    </div>
  );
}
