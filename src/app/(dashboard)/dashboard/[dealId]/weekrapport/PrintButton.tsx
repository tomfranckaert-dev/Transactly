"use client";

export default function PrintButton() {
  return <button onClick={() => window.print()} className="py-[8px] px-[14px] bg-petrol text-on-petrol border-0 rounded-lg font-semibold cursor-pointer">Afdrukken / opslaan als PDF</button>;
}
