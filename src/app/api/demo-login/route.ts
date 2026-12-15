import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isDemoUser } from "@/lib/demo";

/**
 * One-click demo login. Runs on the server only: DEMO_EMAIL and DEMO_PASSWORD are server-side
 * environment variables (no NEXT_PUBLIC_ prefix) and never reach the browser. The Supabase session
 * cookie is set by the server client. POST only, so crawlers and link prefetching cannot trigger it.
 */
export async function POST(request: Request) {
  const fail = (reason: string) => NextResponse.redirect(new URL(`/login?error=${reason}`, request.url), 303);

  const email = process.env.DEMO_EMAIL;
  const password = process.env.DEMO_PASSWORD;
  if (!email || !password) {
    console.error("demo-login: DEMO_EMAIL or DEMO_PASSWORD is not set");
    return fail("demo_unavailable");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    console.error("demo-login: sign-in failed:", error?.message);
    return fail("demo_unavailable");
  }

  // Safety net: if the env vars ever point at a real account, refuse and sign out again.
  if (!isDemoUser(data.user)) {
    console.error("demo-login: configured user is not flagged as a demo user; refusing");
    await supabase.auth.signOut();
    return fail("demo_unavailable");
  }

  return NextResponse.redirect(new URL("/dashboard", request.url), 303);
}
