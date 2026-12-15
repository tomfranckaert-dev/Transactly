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
    <div role="status" className="hidden border-b border-line bg-surface px-4 py-1.5 text-xs text-ink-muted md:block">
      {DEMO_BANNER_TEXT}
    </div>
  );
}
