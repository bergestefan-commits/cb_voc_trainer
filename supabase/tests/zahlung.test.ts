// F49b: Tests für Stripe-Hilfen (Signatur, Formular-Kodierung, Schlüsselprüfung) und die Ereignis-Verarbeitung (ohne Netz, ohne Datenbank).
// Aufruf: deno test --allow-env --allow-read supabase/tests/zahlung.test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { encodeForm, hmacHex, keyProblem, stripePost, verifySignature } from "../functions/_shared/stripe.ts";
import { invoicePeriodEnd, kuendigung, planPasst, probeEnde, seitenAdresse, stripeMail, untilFromPeriodEnd, verarbeiteEreignis } from "../functions/_shared/zahlung.ts";

Deno.test("encodeForm: verschachtelte Namen wie Stripe sie erwartet", () => {
  const s = encodeForm({ mode: "subscription", line_items: [{ quantity: 1, price_data: { currency: "eur", recurring: { interval: "year" } } }], metadata: { a: "x y" }, leer: undefined }).join("&");
  assert(s.includes("mode=subscription"));
  assert(s.includes("line_items%5B0%5D%5Bprice_data%5D%5Brecurring%5D%5Binterval%5D=year"));
  assert(s.includes("metadata%5Ba%5D=x%20y"));
  assert(!s.includes("leer"));
});

Deno.test("Signatur: gültig, falsch, zu alt, ohne Header", async () => {
  const payload = '{"id":"evt_1"}', secret = "whsec_test", t = 1_800_000_000;
  const v1 = await hmacHex(secret, `${t}.${payload}`);
  assertEquals(await verifySignature(payload, `t=${t},v1=${v1}`, secret, t + 10), true);
  assertEquals(await verifySignature(payload, `t=${t},v1=${"0".repeat(64)},v1=${v1}`, secret, t + 10), true);   // mehrere v1 erlaubt
  assertEquals(await verifySignature(payload + " ", `t=${t},v1=${v1}`, secret, t + 10), false);   // Inhalt geändert
  assertEquals(await verifySignature(payload, `t=${t},v1=${v1}`, "whsec_other", t + 10), false);
  assertEquals(await verifySignature(payload, `t=${t},v1=${v1}`, secret, t + 301), false);        // zu alt
  assertEquals(await verifySignature(payload, null, secret, t), false);
  assertEquals(await verifySignature(payload, "v1=abc", secret, t), false);
});

Deno.test("keyProblem: Live-Schlüssel nur mit Freigabe", () => {
  assert(keyProblem(undefined, undefined));
  assert(keyProblem("irgendwas", undefined));
  assertEquals(keyProblem("sk_test_abc", undefined), null);
  assert(keyProblem("sk_live_abc", undefined));
  assertEquals(keyProblem("sk_live_abc", "1"), null);
});

Deno.test("stripePost sendet Bearer-Schlüssel und Formular; Fehler werden zu StripeError", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const ok = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response('{"url":"https://checkout.stripe.com/x"}'); }) as unknown as typeof fetch;
  const r = await stripePost("sk_test_1", "checkout/sessions", { mode: "subscription" }, ok);
  assertEquals(r.url, "https://checkout.stripe.com/x");
  assertEquals(seen!.url, "https://api.stripe.com/v1/checkout/sessions");
  assertEquals((seen!.init.headers as Record<string, string>)["Authorization"], "Bearer sk_test_1");
  assertEquals(seen!.init.body, "mode=subscription");
  const bad = (async () => new Response('{"error":{"message":"No such price"}}', { status: 400 })) as unknown as typeof fetch;
  let msg = ""; try { await stripePost("sk_test_1", "x", {}, bad); } catch (e) { msg = (e as Error).message; }
  assertEquals(msg, "No such price");
});

Deno.test("Regeln: planPasst, probeEnde, untilFromPeriodEnd, seitenAdresse", () => {
  assert(planPasst("family", "family_month") && planPasst("single", "single") && !planPasst("single", "family") && !planPasst("family", "single_month"));
  const now = Date.parse("2026-12-23T12:00:00Z");
  assertEquals(probeEnde(null, now), null);
  assertEquals(probeEnde("2026-12-24T12:00:00Z", now), null);              // < 49 h
  assertEquals(probeEnde("2026-12-26T12:00:00Z", now), Math.floor(Date.parse("2026-12-26T12:00:00Z") / 1000));
  assertEquals(probeEnde("2030-01-01T00:00:00Z", now), null);              // > 730 Tage
  assertEquals(untilFromPeriodEnd(Date.parse("2027-12-23T00:00:00Z") / 1000), "2027-12-26T00:00:00.000Z");
  const lokal = new Request("http://x", { headers: { Origin: "http://localhost:8001" } });
  assertEquals(seitenAdresse(lokal, undefined), "http://localhost:8001");
  const fremd = new Request("http://x", { headers: { Origin: "https://boese.example" } });
  assertEquals(seitenAdresse(fremd, "https://meine.seite/"), "https://meine.seite");
});

// ---- Ereignisse gegen eine kleine Fake-Datenbank ----
function fakeDb() {
  const t: Record<string, any[]> = { subscriptions: [], payments: [], accounts: [{ id: "acc1" }] };
  const rpcs: { fn: string; args: any }[] = [];
  const keyOf: Record<string, string> = { subscriptions: "account_id" };
  const db = {
    rpcs, t,
    rpc: async (fn: string, args: any) => { rpcs.push({ fn, args }); return { error: null }; },
    from: (name: string) => ({
      select: () => ({ eq: (c: string, v: string) => ({ maybeSingle: async () => ({ data: t[name].find((r) => r[c] === v) ?? null }) }) }),
      upsert: async (row: any, o: { onConflict: string }) => {
        const i = t[name].findIndex((r) => r[o.onConflict] === row[o.onConflict]);
        if (i >= 0) t[name][i] = { ...t[name][i], ...row }; else t[name].push(row);
        return { error: null };
      },
      insert: async (row: any) => {
        if (name === "payments" && t.payments.some((p) => p.provider_event_id === row.provider_event_id)) return { error: { code: "23505", message: "dup" } };
        t[name].push(row); return { error: null };
      },
      update: (vals: any) => ({ eq: async (c: string, v: string) => { t[name].filter((r) => r[c] === v).forEach((r) => Object.assign(r, vals)); return { error: null }; } }),
    }),
  };
  void keyOf;
  return db;
}
const checkout = { id: "evt_c", type: "checkout.session.completed", data: { object: { customer: "cus_1", subscription: "sub_1", payment_status: "paid", metadata: { account_id: "acc1", plan: "family" } } } };
const rechnung = (id: string, amount = 3900, end = 1_830_000_000) => ({ id, type: "invoice.paid", data: { object: { id: "in_1", customer: "cus_1", amount_paid: amount, currency: "eur", parent: { subscription_details: { subscription: "sub_1", metadata: { account_id: "acc1", plan: "family" } } }, lines: { data: [{ period: { end } }] } } } });

Deno.test("Ereignis: Kauf, Rechnung, Wiederholung, Probe-Rechnung", async () => {
  const db = fakeDb();
  assertEquals((await verarbeiteEreignis(checkout, db)).status, 200);
  assertEquals(db.t.subscriptions[0].plan, "family");
  assertEquals(db.t.accounts[0].billing_customer_id, "cus_1");
  assertEquals((await verarbeiteEreignis(rechnung("evt_i0", 0), db)).text.includes("ignoriert"), true);   // 0 € = Probezeit
  assertEquals(db.rpcs.length, 0);
  const r = await verarbeiteEreignis(rechnung("evt_i1"), db);
  assertEquals(r.status, 200);
  assertEquals(db.rpcs[0].fn, "grant_paid_plan");
  assertEquals(db.rpcs[0].args.p_until, untilFromPeriodEnd(1_830_000_000));
  assertEquals(db.t.payments.length, 1);
  assertEquals(db.t.subscriptions[0].status, "active");
  await verarbeiteEreignis(rechnung("evt_i1"), db);   // Stripe wiederholt dasselbe Ereignis
  assertEquals(db.t.payments.length, 1);
  assertEquals(invoicePeriodEnd({ period_end: 5 }), 5);
});

Deno.test("Ereignis: Rechnung vor dem Checkout-Ereignis legt das Abo selbst an", async () => {
  const db = fakeDb();
  assertEquals((await verarbeiteEreignis(rechnung("evt_i1"), db)).status, 200);
  assertEquals(db.t.subscriptions[0].subscription_id, "sub_1");
  assertEquals(db.rpcs.length, 1);
});

Deno.test("Ereignis: Rechnung ohne jede Konto-Angabe → 503 (Stripe wiederholt)", async () => {
  const db = fakeDb();
  const e: any = rechnung("evt_x"); delete e.data.object.parent;
  assertEquals((await verarbeiteEreignis(e, db)).status, 503);
});

Deno.test("Ereignis: Abo geändert, Zahlung fehlgeschlagen, Abo beendet", async () => {
  const db = fakeDb();
  await verarbeiteEreignis(checkout, db);
  await verarbeiteEreignis({ id: "e1", type: "customer.subscription.updated", data: { object: { id: "sub_1", customer: "cus_1", status: "active", cancel_at_period_end: true, items: { data: [{ current_period_end: 1_830_000_000 }] } } } }, db);
  assertEquals(db.t.subscriptions[0].cancel_at_period_end, true);
  assertEquals(db.t.subscriptions[0].current_period_end, new Date(1_830_000_000 * 1000).toISOString());
  await verarbeiteEreignis({ id: "e2", type: "invoice.payment_failed", data: { object: { subscription: "sub_1" } } }, db);
  assertEquals(db.t.subscriptions[0].status, "past_due");
  await verarbeiteEreignis({ id: "e3", type: "customer.subscription.deleted", data: { object: { id: "sub_1" } } }, db);
  assertEquals(db.t.subscriptions[0].status, "canceled");
  assertEquals(db.rpcs.at(-1)!.fn, "revoke_paid_plan");
  assertEquals((await verarbeiteEreignis({ id: "e4", type: "charge.refunded", data: { object: {} } }, db)).status, 200);
});

Deno.test("stripeMail: technische Kinder-Adressen werden nicht an Stripe gegeben", () => {
  assertEquals(stripeMail("stefan@vokabelheft.local", "vokabelheft.local"), undefined);
  assertEquals(stripeMail("Mama@Example.de", "vokabelheft.local"), "Mama@Example.de");
  assertEquals(stripeMail(null, "vokabelheft.local"), undefined);
});

Deno.test("Kündigung: cancel_at_period_end (alt) und cancel_at (neu), Rücknahme, Reihenfolge", async () => {
  assertEquals(kuendigung({ cancel_at_period_end: true }), { geplant: true, endeSek: null });
  assertEquals(kuendigung({ cancel_at_period_end: false, cancel_at: 1_830_000_000 }), { geplant: true, endeSek: 1_830_000_000 });
  assertEquals(kuendigung({ cancel_at_period_end: false, cancel_at: null }), { geplant: false, endeSek: null });
  const db = fakeDb();
  await verarbeiteEreignis(checkout, db);
  const upd = (extra: any) => ({ id: "e", type: "customer.subscription.updated", data: { object: { id: "sub_1", customer: "cus_1", status: "active", cancel_at_period_end: false, items: { data: [{ current_period_end: 1_830_000_000 }] }, ...extra } } });
  // neue API-Version: Portal setzt nur cancel_at
  await verarbeiteEreignis(upd({ cancel_at: 1_830_000_000 }), db);
  assertEquals(db.t.subscriptions[0].cancel_at_period_end, true);
  assertEquals(db.t.subscriptions[0].cancel_at, new Date(1_830_000_000 * 1000).toISOString());
  // spätes Checkout-Ereignis und Rechnung setzen die Kündigung nicht zurück
  await verarbeiteEreignis(checkout, db);
  assertEquals(db.t.subscriptions[0].cancel_at_period_end, true);
  await verarbeiteEreignis(rechnung("evt_i9"), db);
  assertEquals(db.t.subscriptions[0].cancel_at_period_end, true);
  assertEquals(db.t.subscriptions[0].status, "active");
  // Kündigung zurückgenommen
  await verarbeiteEreignis(upd({ cancel_at: null }), db);
  assertEquals(db.t.subscriptions[0].cancel_at_period_end, false);
  assertEquals(db.t.subscriptions[0].cancel_at, null);
  // altes Format zurücknehmen/setzen
  await verarbeiteEreignis(upd({ cancel_at_period_end: true }), db);
  assertEquals(db.t.subscriptions[0].cancel_at_period_end, true);
  // beendet; ein verspätetes "updated" oder "paid" macht es nicht wieder aktiv
  await verarbeiteEreignis({ id: "e3", type: "customer.subscription.deleted", data: { object: { id: "sub_1" } } }, db);
  await verarbeiteEreignis(upd({}), db);
  await verarbeiteEreignis(rechnung("evt_i10"), db);
  assertEquals(db.t.subscriptions[0].status, "canceled");
});
