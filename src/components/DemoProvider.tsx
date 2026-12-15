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
    <div role="status" className="bg-deadline-tint border-b border-deadline text-deadline text-[12px] font-semibold py-[6px] px-[16px] text-center">
      {DEMO_BANNER_TEXT}
    </div>
  );
}
