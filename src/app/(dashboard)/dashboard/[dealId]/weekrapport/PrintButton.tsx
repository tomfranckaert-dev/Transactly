"use client";

export default function PrintButton() {
  return <button onClick={() => window.print()} className="rounded-md border-0 bg-petrol px-3 py-1.5 text-[13px] font-semibold text-on-petrol cursor-pointer hover:bg-petrol-strong">Afdrukken / opslaan als PDF</button>;
}
