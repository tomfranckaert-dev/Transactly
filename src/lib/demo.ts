/**
 * Demo mode helpers. The shared demo user is marked with `app_metadata.is_demo = true`.
 * app_metadata can only be written with the service role key, so a visitor cannot give
 * (or remove) the flag on their own account.
 */
export const DEMO_BANNER_TEXT = "Demo-modus: alle gegevens zijn fictief en worden elke nacht gereset.";

/** Paths a demo visitor may not open (settings, API keys, integrations). */
export const DEMO_BLOCKED_PATHS = ["/dashboard/instellingen", "/dashboard/whatsapp-instellingen"];

export function isDemoUser(user: { app_metadata?: Record<string, unknown> } | null | undefined): boolean {
  return user?.app_metadata?.is_demo === true;
}

export function isBlockedForDemo(pathname: string): boolean {
  return DEMO_BLOCKED_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
