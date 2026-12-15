"use client";

import { createContext, useContext } from "react";
import { DEMO_BANNER_TEXT } from "@/lib/demo";

const DemoContext = createContext(false);

/** True inside the dashboard when the visitor is signed in as the shared demo user. */
export const useIsDemo = () => useContext(DemoContext);

export function DemoProvider({ isDemo, children }: { isDemo: boolean; children: React.ReactNode }) {
  return <DemoContext.Provider value={isDemo}>{children}</DemoContext.Provider>;
}

export function DemoBanner() {
  return (
    <div role="status" style={{ background: "#fef3c7", borderBottom: "1px solid #fcd34d", color: "#92400e", fontSize: 12, fontWeight: 600, padding: "6px 16px", textAlign: "center" }}>
      {DEMO_BANNER_TEXT}
    </div>
  );
}
