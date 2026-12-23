// Supabase Edge Function "stripe-webhook" (F49b)
// Empfängt die Ereignisse von Stripe, prüft die Signatur und schaltet Tarife frei oder beendet sie.
// Wird von Stripe aufgerufen, nicht vom Browser: deshalb ohne Login-Prüfung deployen (--no-verify-jwt); der Schutz ist die Signatur.
// Secrets: STRIPE_WEBHOOK_SECRET (whsec_…, vom Webhook im Stripe-Dashboard bzw. von `stripe listen`).
// Beim Webhook im Dashboard nötig: checkout.session.completed, customer.subscription.created/updated/deleted, invoice.paid, invoice.payment_failed.

import { createClient } from "npm:@supabase/supabase-js@2";
import { verifySignature } from "../_shared/stripe.ts";
import { verarbeiteEreignis } from "../_shared/zahlung.ts";

const text = (body: string, status = 200) => new Response(body, { status });

Deno.serve(async (req) => {
  if (req.method !== "POST") return text("Nur POST.", 405);
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) return text("Webhook ist nicht eingerichtet.", 503);
  const payload = await req.text();   // Rohtext: die Signatur gilt für genau diese Bytes
  if (!(await verifySignature(payload, req.headers.get("Stripe-Signature"), secret))) return text("Signatur ungültig.", 400);
  let event: any;
  try { event = JSON.parse(payload); } catch { return text("Ungültige Anfrage.", 400); }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const r = await verarbeiteEreignis(event, admin as any);
    console.log(`stripe ${event.type} ${event.id}: ${r.status} ${r.text}`);
    return text(r.text, r.status);
  } catch (e) {
    console.error(`stripe ${event?.type} ${event?.id} fehlgeschlagen:`, e);
    return text("Fehler, bitte wiederholen.", 500);   // Stripe wiederholt
  }
});
