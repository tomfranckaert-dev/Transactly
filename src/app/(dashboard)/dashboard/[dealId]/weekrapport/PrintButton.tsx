"use client";

export default function PrintButton() {
  return <button onClick={() => window.print()} style={{ padding: "8px 14px", background: "#0284c7", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer" }}>Afdrukken / opslaan als PDF</button>;
}
