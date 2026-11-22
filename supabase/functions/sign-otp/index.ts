import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: who } = await admin.auth.getUser(token);
    if (!who?.user) return json({ error: "Not logged in" }, 401);
    const { data: me } = await admin.from("profiles").select("*").eq("id", who.user.id).single();
    if (!me || me.role !== "admin" || !me.active) return json({ error: "Only admins can sign" }, 403);

    const body = await req.json();
    const { data: p } = await admin.from("approvals").select("*").eq("id", body.id).single();
    if (!p) return json({ error: "Request not found" }, 404);
    if (p.status !== "pending") return json({ error: "This request is no longer pending" }, 400);
    if ((p.signatures || []).some((s: { by: string }) => s.by === me.id)) return json({ error: "You have already signed" }, 400);

    if (body.action === "send") {
      const email = String(body.email || me.email || "").trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Enter a valid email" }, 400);
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      await admin.from("approval_otps").upsert({ approval_id: p.id, user_id: me.id, otp_hash: await sha(`${p.id}:${me.id}:${otp}`), email, expires_at: Date.now() + 10 * 60000, attempts: 0 });
      const key = Deno.env.get("RESEND_API_KEY");
      if (key) {
        const from = Deno.env.get("OTP_FROM_EMAIL") || "Anubhuti Society <onboarding@resend.dev>";
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to: [email], subject: `Signing code for "${p.title}"`,
            html: `<p>Your one-time code to sign <b>${p.title}</b> (₹${Number(p.amount || 0).toLocaleString("en-IN")}) is:</p><h2 style="letter-spacing:6px">${otp}</h2><p>Valid for 10 minutes. If you did not request this, ignore this email.</p>` }),
        });
        if (!r.ok) return json({ error: "Email could not be sent: " + (await r.text()).slice(0, 200) }, 502);
        return json({ ok: true, sent: true, email });
      }
      return json({ ok: true, sent: false, email, devOtp: otp });
    }

    if (body.action === "verify") {
      const { data: o } = await admin.from("approval_otps").select("*").eq("approval_id", p.id).eq("user_id", me.id).maybeSingle();
      if (!o || Date.now() > o.expires_at) return json({ error: "Code expired. Send a new one." }, 400);
      if (o.attempts >= 5) return json({ error: "Too many attempts. Send a new code." }, 429);
      if (o.otp_hash !== await sha(`${p.id}:${me.id}:${String(body.otp || "").trim()}`)) {
        await admin.from("approval_otps").update({ attempts: o.attempts + 1 }).eq("approval_id", p.id).eq("user_id", me.id);
        return json({ error: "Wrong code" }, 400);
      }
      const { data: cfg } = await admin.from("society_config").select("required_signatures").eq("id", 1).single();
      const at = Date.now();
      const sigId = (await sha(`sign:${p.id}:${me.id}:${at}:${p.title}:${p.amount}`)).slice(0, 16);
      const sigs = [...(p.signatures || []), { by: me.id, name: me.name || me.username, email: o.email, at, sigId }];
      const done = sigs.length >= (cfg?.required_signatures || 1);
      await admin.from("approvals").update({ signatures: sigs, status: done ? "approved" : "pending", approved_at: done ? at : null }).eq("id", p.id);
      await admin.from("approval_otps").delete().eq("approval_id", p.id).eq("user_id", me.id);
      return json({ ok: true, approved: done });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
