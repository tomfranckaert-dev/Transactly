import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Self-hosted (src/app/fonts), so the build does not need to reach Google Fonts.
const sans = localFont({ src: "./fonts/InterTight-latin-wght.woff2", weight: "400 700", variable: "--font-sans", display: "swap" });
const mono = localFont({ src: "./fonts/JetBrainsMono-latin-wght.woff2", weight: "400 500", variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Transactly.nl",
  description: "Beheer je pipeline, volg deals en sluit meer business.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl" data-theme="light" className={`${sans.variable} ${mono.variable}`}>
      <body className="font-sans text-ink bg-surface-sunken">{children}</body>
    </html>
  );
}
