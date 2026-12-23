// Supabase Edge Function "portal" (F49b)
// Gibt die Adresse des Stripe-Kundenportals zurück ({ url }): Zahlungsart ändern, Rechnungen, Abo kündigen.
// Nur Eltern, nur wenn das eigene Konto schon ein Abo hat. Nicht von payments_enabled abhängig (wer schon zahlt, darf verwalten).
// Das Portal muss einmal im Stripe-Dashboard gespeichert sein (Einstellungen → Billing → Kundenportal). Secret: STRIPE_SECRET_KEY.

import { createClient } from "npm:@supabase/supabase-js@2";
import { withCors } from "../_shared/cors.ts";
import { keyProblem, StripeError, stripePost } from "../_shared/stripe.ts";
import { seitenAdresse } from "../_shared/zahlung.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(withCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Nur POST." }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) return json({ error: "Bitte melde dich an." }, 401);
  const caller = createClient(url, req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: u, error: uerr } = await caller.auth.getUser();
  if (uerr || !u?.user) return json({ error: "Bitte melde dich an." }, 401);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: me } = await admin.from("profiles").select("id,role,account_id").eq("id", u.user.id).maybeSingle();
  if (!me || me.role !== "parent") return json({ error: "Nur für Eltern." }, 403);

  const key = Deno.env.get("STRIPE_SECRET_KEY");
  const kp = keyProblem(key);
  if (kp) return json({ error: kp }, 503);
  const { data: sub } = await admin.from("subscriptions").select("customer_id").eq("account_id", me.account_id).maybeSingle();
  if (!sub) return json({ error: "Du hast noch kein Abo." }, 404);
  try {
    const s = await stripePost(key!, "billing_portal/sessions", { customer: sub.customer_id, return_url: `${seitenAdresse(req)}/konto.html` });
    return json({ url: s.url });
  } catch (e) {
    console.error("portal:", e instanceof StripeError ? `${e.status} ${e.stripeMessage}` : e);
    return json({ error: "Das Kundenportal ist gerade nicht erreichbar. Versuch es später noch einmal." }, 502);
  }
}));
