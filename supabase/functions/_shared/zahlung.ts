import { erlaubteHerkuenfte } from "./cors.ts";
// F49b: Regeln und Ereignis-Verarbeitung für Stripe (ohne Netzwerk testbar).
// Der Webhook verarbeitet jedes Ereignis so, dass eine Wiederholung nichts doppelt macht (grant_paid_plan nimmt das spätere Ende,
// payments.provider_event_id ist eindeutig).

export const PUFFER_TAGE = 3;            // so lange gilt der Tarif nach Periodenende noch (Zahlung läuft evtl. noch)
export const BEZAHLT_STATUS = ["active", "trialing", "past_due"];



/** Wohin Stripe nach dem Bezahlen zurückleitet: die aufrufende Seite (auch lokal), sonst SITE_URL, sonst die Standardadresse. */
export function seitenAdresse(req: Request, siteUrl = Deno.env.get("SITE_URL")): string {
  const origin = req.headers.get("Origin");
  if (origin && erlaubteHerkuenfte().includes(origin)) return origin;
  return (siteUrl ?? "https://vokabeltrainer.stefanberge.com").replace(/\/$/, "");
}

/** Mail für Stripe: technische Adressen (@vokabelheft.local) gibt es nicht als Postfach, dann fragt Stripe selbst danach. */
export function stripeMail(email: string | undefined | null, kidDomain = Deno.env.get("KIDS_EMAIL_DOMAIN") ?? "vokabelheft.local"): string | undefined {
  const m = (email ?? "").trim();
  if (!m || m.toLowerCase().endsWith("@" + kidDomain.toLowerCase())) return undefined;
  return m;
}

type Db = { from: (t: string) => any; rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: any }> };

/** Tarif-Passung: Familienkonten kaufen family*, Einzelkonten single*. */
export function planPasst(kontoTyp: string, plan: string): boolean {
  return (kontoTyp === "family" && plan.startsWith("family")) || (kontoTyp === "single" && plan.startsWith("single"));
}

/** Gratiszeit (Beta/Geschenk) mitnehmen: nur wenn plan_until mindestens 49 Stunden entfernt und höchstens 730 Tage. */
export function probeEnde(planUntil: string | null, nowMs = Date.now()): number | null {
  if (!planUntil) return null;
  const t = Date.parse(planUntil);
  if (!Number.isFinite(t)) return null;
  const sec = Math.floor(t / 1000), nowSec = Math.floor(nowMs / 1000);
  return sec >= nowSec + 49 * 3600 && sec <= nowSec + 730 * 86400 ? sec : null;
}

export function untilFromPeriodEnd(endSec: number, puffer = PUFFER_TAGE): string {
  return new Date((endSec + puffer * 86400) * 1000).toISOString();
}

/** Aus Rechnung/Abo die Felder holen, die je nach Stripe-API-Version an anderer Stelle stehen. */
export function invoiceSubscriptionId(inv: any): string | null {
  return inv?.subscription ?? inv?.parent?.subscription_details?.subscription ?? null;
}
export function invoiceMetadata(inv: any): Record<string, string> {
  return inv?.subscription_details?.metadata ?? inv?.parent?.subscription_details?.metadata ?? inv?.lines?.data?.[0]?.metadata ?? {};
}
export function invoicePeriodEnd(inv: any): number | null {
  const e = inv?.lines?.data?.[0]?.period?.end ?? inv?.period_end;
  return typeof e === "number" ? e : null;
}
/** Kündigung vorgemerkt? Ältere API-Versionen setzen cancel_at_period_end, neuere (cancel_at_period_end ist veraltet) ein Datum in cancel_at.
 *  Gibt das Enddatum in Sekunden zurück, true ohne bekanntes Datum, sonst false. */
export function kuendigung(sub: any): { geplant: boolean; endeSek: number | null } {
  const at = typeof sub?.cancel_at === "number" ? sub.cancel_at : null;
  return { geplant: !!sub?.cancel_at_period_end || at !== null, endeSek: at };
}
export function subscriptionPeriodEnd(sub: any): number | null {
  const e = sub?.current_period_end ?? sub?.items?.data?.[0]?.current_period_end;
  return typeof e === "number" ? e : null;
}

async function einzel(db: Db, table: string, col: string, val: string) {
  const { data } = await db.from(table).select("*").eq(col, val).maybeSingle();
  return data ?? null;
}

async function setzeAbo(db: Db, row: Record<string, unknown>) {
  const { error } = await db.from("subscriptions").upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "account_id" });
  if (error) throw new Error("subscriptions: " + error.message);
}

export type Ergebnis = { status: number; text: string };

/** Verarbeitet ein Stripe-Ereignis. status 200 = erledigt/ignoriert, 503 = später noch einmal (Stripe wiederholt dann). */
export async function verarbeiteEreignis(event: any, db: Db): Promise<Ergebnis> {
  const obj = event?.data?.object ?? {};
  switch (event?.type) {
    case "checkout.session.completed": {
      const account = obj.metadata?.account_id ?? obj.client_reference_id, plan = obj.metadata?.plan;
      if (!account || !plan || !obj.customer || !obj.subscription) return { status: 200, text: "ohne Konto, ignoriert" };
      const old = await einzel(db, "subscriptions", "account_id", account);
      await setzeAbo(db, {
        account_id: account, customer_id: obj.customer, subscription_id: obj.subscription, plan,
        status: old?.subscription_id === obj.subscription ? old.status : (obj.payment_status === "paid" ? "active" : "trialing"),
        current_period_end: old?.subscription_id === obj.subscription ? old.current_period_end : null,
        cancel_at_period_end: old?.subscription_id === obj.subscription ? old.cancel_at_period_end : false,
        cancel_at: old?.subscription_id === obj.subscription ? old.cancel_at ?? null : null,
      });
      await db.from("accounts").update({ billing_customer_id: obj.customer }).eq("id", account);
      return { status: 200, text: "Abo angelegt" };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const row = (await einzel(db, "subscriptions", "subscription_id", obj.id)) ?? (obj.metadata?.account_id ? await einzel(db, "subscriptions", "account_id", obj.metadata.account_id) : null);
      const account = row?.account_id ?? obj.metadata?.account_id, plan = row?.plan ?? obj.metadata?.plan;
      if (!account || !plan) return { status: 503, text: "Konto noch unbekannt" };
      if (row?.status === "canceled" && obj.status !== "canceled") return { status: 200, text: "beendetes Abo, später Ereignis ignoriert" };
      const end = subscriptionPeriodEnd(obj), k = kuendigung(obj);
      await setzeAbo(db, {
        account_id: account, customer_id: obj.customer, subscription_id: obj.id, plan, status: obj.status,
        current_period_end: end ? new Date(end * 1000).toISOString() : row?.current_period_end ?? null,
        cancel_at_period_end: k.geplant,
        cancel_at: k.endeSek ? new Date(k.endeSek * 1000).toISOString() : null,
      });
      return { status: 200, text: "Abo aktualisiert" };
    }
    case "customer.subscription.deleted": {
      const row = await einzel(db, "subscriptions", "subscription_id", obj.id);
      if (!row) return { status: 200, text: "unbekanntes Abo, ignoriert" };
      await setzeAbo(db, { ...row, status: "canceled", cancel_at_period_end: false, cancel_at: null });
      const { error } = await db.rpc("revoke_paid_plan", { p_account: row.account_id });
      if (error) throw new Error("revoke_paid_plan: " + error.message);
      return { status: 200, text: "Abo beendet" };
    }
    case "invoice.payment_failed": {
      const sub = invoiceSubscriptionId(obj);
      const row = sub ? await einzel(db, "subscriptions", "subscription_id", sub) : null;
      if (row) await setzeAbo(db, { ...row, status: "past_due" });
      return { status: 200, text: "Zahlung fehlgeschlagen vermerkt" };
    }
    case "invoice.paid": {
      if (!(obj.amount_paid > 0)) return { status: 200, text: "0-Euro-Rechnung (Probezeit), ignoriert" };
      const subId = invoiceSubscriptionId(obj), meta = invoiceMetadata(obj);
      let row = subId ? await einzel(db, "subscriptions", "subscription_id", subId) : null;
      if (!row && subId && meta.account_id && meta.plan && obj.customer) {   // Rechnung kam vor dem Checkout-Ereignis an
        await setzeAbo(db, { account_id: meta.account_id, customer_id: obj.customer, subscription_id: subId, plan: meta.plan, status: "active", current_period_end: null, cancel_at_period_end: false, cancel_at: null });
        row = await einzel(db, "subscriptions", "subscription_id", subId);
      }
      const end = invoicePeriodEnd(obj);
      if (!row || !end) return { status: 503, text: "Abo oder Zeitraum noch unbekannt" };
      const until = untilFromPeriodEnd(end);
      const { error } = await db.rpc("grant_paid_plan", { p_account: row.account_id, p_plan: row.plan, p_until: until });
      if (error) throw new Error("grant_paid_plan: " + error.message);
      await setzeAbo(db, { ...row, status: row.status === "canceled" ? "canceled" : "active", current_period_end: new Date(end * 1000).toISOString() });   // Kündigungsfelder bleiben unberührt
      const { error: pe } = await db.from("payments").insert({
        account_id: row.account_id, provider_event_id: event.id, invoice_id: obj.id ?? null, amount_cents: obj.amount_paid,
        currency: obj.currency ?? "eur", plan: row.plan, period_to: new Date(end * 1000).toISOString(), status: "paid",
      });
      if (pe && pe.code !== "23505") throw new Error("payments: " + pe.message);   // 23505 = Wiederholung desselben Ereignisses
      return { status: 200, text: "Tarif freigeschaltet bis " + until };
    }
    default:
      return { status: 200, text: "Ereignis ignoriert" };
  }
}
