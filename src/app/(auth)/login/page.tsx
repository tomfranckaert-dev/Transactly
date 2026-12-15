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

  const inp: React.CSSProperties = { width: "100%", background: "#f8fafc", border: "1px solid #e8ecf0", borderRadius: "8px", padding: "10px 12px", fontSize: "13px", color: "#0f172a", outline: "none", boxSizing: "border-box", fontFamily: "DM Sans, Helvetica Neue, sans-serif" };
  const lbl: React.CSSProperties = { display: "block", fontSize: "13px", fontWeight: "500", color: "#0f172a", marginBottom: "6px" };

  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}>
      <div style={{ width: "100%", maxWidth: "380px" }}>
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: "32px" }}>
          <div style={{ width: "48px", height: "48px", borderRadius: "12px", background: "linear-gradient(135deg, #0ea5e9, #0284c7)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: "700", fontSize: "22px", margin: "0 auto 12px" }}>T</div>
          <h1 style={{ fontSize: "20px", fontWeight: "700", color: "#0f172a", letterSpacing: "-0.5px", margin: "0 0 4px" }}>Welkom terug</h1>
          <p style={{ fontSize: "13px", color: "#64748b", margin: 0 }}>Log in op je Transactly account</p>
        </div>

        {/* Card */}
        <div style={{ background: "#fff", border: "1px solid #e8ecf0", borderRadius: "12px", padding: "24px", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
          {error && (
            <div style={{ background: "#fff1f2", border: "1px solid rgba(239,68,68,0.2)", borderRadius: "8px", padding: "10px 12px", fontSize: "13px", color: "#ef4444", marginBottom: "16px" }}>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: "14px" }}>
              <label style={lbl}>E-mailadres</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={inp} placeholder="jij@voorbeeld.nl" />
            </div>
            <div style={{ marginBottom: "20px" }}>
              <label style={lbl}>Wachtwoord</label>
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} style={inp} placeholder="••••••••" />
            </div>
            <button type="submit" disabled={loading} style={{ width: "100%", background: "#0284c7", color: "#fff", border: "none", borderRadius: "8px", padding: "10px 14px", fontSize: "13px", fontWeight: "600", cursor: "pointer", opacity: loading ? 0.6 : 1, fontFamily: "DM Sans, Helvetica Neue, sans-serif" }}>
              {loading ? "Inloggen…" : "Inloggen"}
            </button>
          </form>
        </div>

        {/* One-click demo: signs in server-side as the shared demo user, no typing needed. */}
        <form action="/api/demo-login" method="post" style={{ marginTop: "12px" }}>
          <button type="submit" style={{ width: "100%", background: "#f0f9ff", color: "#0284c7", border: "1px solid #bae6fd", borderRadius: "8px", padding: "10px 14px", fontSize: "13px", fontWeight: "600", cursor: "pointer", fontFamily: "DM Sans, Helvetica Neue, sans-serif" }}>
            Probeer de demo
          </button>
          <p style={{ textAlign: "center", fontSize: "11px", color: "#94a3b8", margin: "6px 0 0" }}>Geen account nodig · fictieve gegevens</p>
        </form>

        <p style={{ textAlign: "center", fontSize: "13px", color: "#64748b", marginTop: "16px" }}>
          Nog geen account?{" "}
          <Link href="/signup" style={{ color: "#0284c7", fontWeight: "600", textDecoration: "none" }}>Registreren</Link>
        </p>
      </div>
    </div>
  );
}
