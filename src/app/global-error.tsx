"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="nl">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 32, color: "#0f172a" }}>
        <h1 style={{ fontSize: 22 }}>Er ging iets mis</h1>
        <p style={{ color: "#475569" }}>De fout is gemeld. Probeer het opnieuw; lukt het niet, neem dan contact op met je beheerder.</p>
        <button type="button" onClick={() => reset()} style={{ marginTop: 12, padding: "10px 16px", borderRadius: 8, border: 0, background: "#0284c7", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
          Opnieuw proberen
        </button>
      </body>
    </html>
  );
}
