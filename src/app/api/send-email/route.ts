import { Resend } from "resend";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isDemoUser } from "@/lib/demo";

export async function POST(req: Request) {
  // Demo visitors never send real email: pretend success so the UI flow still works.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (isDemoUser(user)) {
    return NextResponse.json({ success: true, demo: true });
  }

  const { to, subject, html } = await req.json();

  if (!to || !subject || !html) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: "Transactly <noreply@transactly.nl>",
    to,
    subject,
    html,
  });

  if (error) {
    return NextResponse.json({ error }, { status: 500 });
  }

  return NextResponse.json({ success: true, data });
}
