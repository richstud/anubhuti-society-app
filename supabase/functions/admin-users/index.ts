import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const DOMAIN = "anubhuti-society.app";
const emailOf = (u: string) => `${u.trim().toLowerCase()}@${DOMAIN}`;
const nowMs = () => Date.now();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: who } = await admin.auth.getUser(token);
    if (!who?.user) return json({ error: "Not logged in" }, 401);
    const { data: me } = await admin.from("profiles").select("*").eq("id", who.user.id).single();
    if (!me || me.role !== "admin" || !me.active) return json({ error: "Only admins can do this" }, 403);

    const body = await req.json();
    const action = body.action;

    if (action === "create") {
      const role = body.role === "security" ? "security" : "member";
      const username = String(body.username || "").trim();
      if (!/^[A-Za-z0-9_.-]{3,20}$/.test(username)) return json({ error: "Invalid username" }, 400);
      if (String(body.password || "").length < 6) return json({ error: "Password must be at least 6 characters" }, 400);
      const uname = role === "member" ? username.toUpperCase() : username.toLowerCase();
      const prof = {
        username: uname, role, name: String(body.name || "").trim(), phone: String(body.phone || "").trim(), email: String(body.email || "").trim(),
        wing: role === "member" ? body.wing : null, flat: role === "member" ? uname : null,
        active: true, must_change: true, created_by: me.id, created_at: nowMs(), removed_at: null, removed_reason: null, removed_by: null,
      };
      const { data: ex } = await admin.from("profiles").select("*").ilike("username", uname).maybeSingle();
      if (ex && ex.active) return json({ error: `${uname} already exists` }, 409);
      if (ex && ex.role === "admin") return json({ error: "That username is reserved" }, 409);
      if (ex) {
        const { error: e1 } = await admin.auth.admin.updateUserById(ex.id, { password: body.password, ban_duration: "none" });
        if (e1) return json({ error: e1.message }, 400);
        const { error: e2 } = await admin.from("profiles").update(prof).eq("id", ex.id);
        if (e2) return json({ error: e2.message }, 400);
        return json({ ok: true, id: ex.id, username: uname });
      }
      const { data: cu, error: ce } = await admin.auth.admin.createUser({ email: emailOf(uname), password: body.password, email_confirm: true });
      if (ce || !cu.user) return json({ error: ce?.message || "Could not create user" }, 400);
      const { error: pe } = await admin.from("profiles").insert({ id: cu.user.id, ...prof });
      if (pe) { await admin.auth.admin.deleteUser(cu.user.id); return json({ error: pe.message }, 400); }
      return json({ ok: true, id: cu.user.id, username: uname });
    }

    const { data: target } = await admin.from("profiles").select("*").eq("id", body.id).maybeSingle();
    if (!target) return json({ error: "User not found" }, 404);
    if (target.role === "admin") return json({ error: "Admin accounts are managed in the database" }, 403);

    if (action === "reset_password") {
      if (String(body.password || "").length < 6) return json({ error: "Password must be at least 6 characters" }, 400);
      const { error } = await admin.auth.admin.updateUserById(target.id, { password: body.password });
      if (error) return json({ error: error.message }, 400);
      await admin.from("profiles").update({ must_change: true }).eq("id", target.id);
      return json({ ok: true });
    }
    if (action === "remove") {
      const reason = String(body.reason || "").trim();
      if (reason.length < 5) return json({ error: "A reason is required" }, 400);
      await admin.auth.admin.updateUserById(target.id, { ban_duration: "876000h" });
      await admin.from("profiles").update({ active: false, removed_at: nowMs(), removed_reason: reason, removed_by: me.id }).eq("id", target.id);
      await admin.from("removals").insert({ user_id: target.id, username: target.username, name: target.name, flat: target.flat || "", role: target.role, reason, action: "removed", by: me.id });
      return json({ ok: true });
    }
    if (action === "restore") {
      const reason = String(body.reason || "").trim();
      if (!reason) return json({ error: "A reason is required" }, 400);
      if (target.role === "member") {
        const { data: other } = await admin.from("profiles").select("id").eq("flat", target.flat).eq("active", true).eq("role", "member").maybeSingle();
        if (other) return json({ error: `Flat ${target.flat} already has an active account` }, 409);
      }
      await admin.auth.admin.updateUserById(target.id, { ban_duration: "none" });
      await admin.from("profiles").update({ active: true, removed_at: null, removed_reason: null, removed_by: null }).eq("id", target.id);
      await admin.from("removals").insert({ user_id: target.id, username: target.username, name: target.name, flat: target.flat || "", role: target.role, reason, action: "restored", by: me.id });
      return json({ ok: true });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
