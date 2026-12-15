import type { Alert } from "./alerts";

export function href(a: Alert): string {
  return `/dashboard/${a.dealId}${a.section ? `?section=${a.section}` : ""}`;
}
