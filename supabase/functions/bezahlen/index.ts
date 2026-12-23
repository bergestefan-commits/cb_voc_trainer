// Supabase Edge Function "bezahlen" (F49b)
// Legt eine Stripe-Checkout-Sitzung für ein Abo an und gibt die Adresse der Stripe-Seite zurück ({ url }).
// Nur Eltern, nur fürs eigene Konto. Gesperrt, solange app_settings.payments_enabled aus ist (Betreiber dürfen immer, zum Testen).
// Preise stehen in der Tabelle price_list (keine Produkte im Stripe-Dashboard nötig). Secrets: STRIPE_SECRET_KEY, optional SITE_URL.
// Aufruf (POST, JSON): { plan: "family" | "single" | "family_month" | "single_month" }

import { createClient } from "npm:@supabase/supabase-js@2";
import { withCors } from "../_shared/cors.ts";
import { keyProblem, StripeError, stripePost } from "../_shared/stripe.ts";
import { BEZAHLT_STATUS, planPasst, probeEnde, seitenAdresse, stripeMail } from "../_shared/zahlung.ts";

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
  const { data: me } = await admin.from("profiles").select("id,role,account_id,is_operator").eq("id", u.user.id).maybeSingle();
  if (!me || me.role !== "parent") return json({ error: "Nur für Eltern." }, 403);

  // Sperre: normale Konten erst, wenn der Betreiber das Bezahlen eingeschaltet hat
  const { data: set } = await admin.from("app_settings").select("payments_enabled").eq("id", true).maybeSingle();
  if (!set?.payments_enabled && !me.is_operator) return json({ error: "Bezahlen ist noch nicht freigeschaltet." }, 403);

  const key = Deno.env.get("STRIPE_SECRET_KEY");
  const kp = keyProblem(key);
  if (kp) return json({ error: kp }, 503);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage." }, 400); }
  const plan = String(body.plan ?? "");

  const { data: price } = await admin.from("price_list").select("*").eq("plan", plan).maybeSingle();
  if (!price) return json({ error: "Diesen Tarif gibt es nicht." }, 400);
  const { data: acc } = await admin.from("accounts").select("id,type,name,plan_until,billing_customer_id").eq("id", me.account_id).maybeSingle();
  if (!acc) return json({ error: "Konto nicht gefunden." }, 404);
  if (!planPasst(acc.type, plan)) return json({ error: "Dieser Tarif passt nicht zu deinem Konto." }, 400);

  const { data: sub } = await admin.from("subscriptions").select("status").eq("account_id", acc.id).maybeSingle();
  if (sub && BEZAHLT_STATUS.includes(sub.status)) return json({ error: "Du hast schon ein Abo. Du kannst es unter „Abo verwalten“ ändern." }, 409);

  const site = seitenAdresse(req);
  const trial = probeEnde(acc.plan_until);
  const meta = { account_id: acc.id, plan };
  const params: Record<string, unknown> = {
    mode: "subscription",
    locale: "de",
    client_reference_id: acc.id,
    success_url: `${site}/konto.html?kauf=ok`,
    cancel_url: `${site}/konto.html?kauf=abgebrochen`,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: price.currency, unit_amount: price.amount_cents, recurring: { interval: price.interval },
        product_data: { name: `Vokabelheft – ${price.label}` },
      },
    }],
    metadata: meta,
    subscription_data: { metadata: meta, ...(trial ? { trial_end: trial } : {}) },
    ...(acc.billing_customer_id ? { customer: acc.billing_customer_id } : { customer_email: stripeMail(u.user.email) }),
  };
  try {
    const s = await stripePost(key!, "checkout/sessions", params);
    return json({ url: s.url });
  } catch (e) {
    console.error("bezahlen:", e instanceof StripeError ? `${e.status} ${e.stripeMessage}` : e);
    return json({ error: "Die Zahlungsseite ist gerade nicht erreichbar. Versuch es später noch einmal." }, 502);
  }
}));
