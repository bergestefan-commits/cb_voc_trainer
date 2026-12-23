// Test der Edge Function "konten-aufraeumen" und der Regeln in _shared/inaktiv.ts (F44b), mit Ersatz-Client und Ersatz-Mailer.
// Aufruf:  deno test --allow-env --allow-read --import-map=supabase/tests/personen-importmap.json supabase/tests/konten-aufraeumen.test.ts
import { db } from "./fake-supabase.ts";
import { entscheide, GRACE_DAYS } from "../functions/_shared/inaktiv.ts";

let handler: (r: Request) => Promise<Response> | Response = () => new Response("nicht gestartet");
(Deno as unknown as { serve: unknown }).serve = (h: typeof handler) => { handler = h; return {}; };
Deno.env.set("SUPABASE_URL", "http://fake"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service"); Deno.env.set("CRON_SECRET", "geheim");
const mails: { to: string; subject: string; text: string }[] = [];
let mailFehler = false;
(globalThis as unknown as { __vhSendMail: unknown }).__vhSendMail = (to: string, subject: string, text: string) => {
  if (mailFehler) return Promise.reject(new Error("smtp kaputt"));
  mails.push({ to, subject, text }); return Promise.resolve();
};
await import("../functions/konten-aufraeumen/index.ts");

const eq = (a: unknown, b: unknown, msg: string) => { if (a !== b) throw new Error(`${msg}: erwartet ${b}, ist ${a}`); };
const JETZT = new Date("2026-12-22T12:00:00Z");
const vor = (monate: number, tage = 0) => { const d = new Date(JETZT); d.setUTCMonth(d.getUTCMonth() - monate); d.setUTCDate(d.getUTCDate() - tage); return d.toISOString(); };

Deno.test("Regeln: wann mahnen, warten, löschen, zurücksetzen", () => {
  const z = (last: string | null, notice: string | null) => ({ account_id: "x", last_activity: last, notice_at: notice });
  eq(entscheide(z(vor(23), null), JETZT), "nichts", "23 Monate: noch aktiv");
  eq(entscheide(z(vor(24, 1), null), JETZT), "mahnen", "über 24 Monate: mahnen");
  eq(entscheide(z(null, null), JETZT), "nichts", "ohne Aktivität nie anfassen");
  eq(entscheide(z(vor(25), vor(0, 5)), JETZT), "warten", "Frist läuft");
  eq(entscheide(z(vor(25), vor(0, GRACE_DAYS)), JETZT), "loeschen", "Frist um");
  eq(entscheide(z(vor(25), vor(0, GRACE_DAYS - 1)), JETZT), "warten", "einen Tag vor der Frist");
  eq(entscheide(z(vor(0, 3), vor(0, 20)), JETZT), "zuruecksetzen", "Aktivität nach der Mail");
  eq(entscheide(z(vor(23), vor(0, 40)), JETZT), "zuruecksetzen", "wieder unter 24 Monaten");
  eq(entscheide(z(vor(25), "kaputt"), JETZT) === "loeschen", false, "kaputtes Datum löscht nie");
});

const reset = () => {
  mails.length = 0; mailFehler = false;
  db.users = []; db.seq = 0; db.pending = []; db.unconfirmed = [];
  db.accounts = [{ id: "alt", type: "family" }, { id: "neu", type: "family" }, { id: "gemahnt", type: "family" }, { id: "faellig", type: "family" }, { id: "aktiv-nach-mail", type: "family" }] as never;
  db.profiles = [
    { id: "p-alt", username: "alt", display_name: "Alt", role: "parent", account_id: "alt" },
    { id: "k-alt", username: "kalt", display_name: "Kalt", role: "kid", account_id: "alt" },
    { id: "p-neu", username: "neu", display_name: "Neu", role: "parent", account_id: "neu" },
    { id: "p-gemahnt", username: "gemahnt", display_name: "Gemahnt", role: "parent", account_id: "gemahnt" },
    { id: "p-faellig", username: "faellig", display_name: "Fällig", role: "parent", account_id: "faellig" },
    { id: "k-faellig", username: "kfaellig", display_name: "KF", role: "kid", account_id: "faellig" },
    { id: "p-anm", username: "anm", display_name: "Anm", role: "parent", account_id: "aktiv-nach-mail" },
  ];
  db.emails = { "p-alt": "alt@example.org", "p-neu": "neu@example.org", "p-gemahnt": "g@example.org", "p-faellig": "f@example.org", "p-anm": "a@example.org" };
  db.decks = [{ id: "d-faellig", owner_account: "faellig", visibility: "private" }]; db.shares = [];
  db.inactive = [
    { account_id: "alt", last_activity: vor(30), notice_at: null },
    { account_id: "neu", last_activity: vor(2), notice_at: null },
    { account_id: "gemahnt", last_activity: vor(30), notice_at: vor(0, 5) },
    { account_id: "faellig", last_activity: vor(30), notice_at: vor(0, 31) },
    { account_id: "aktiv-nach-mail", last_activity: vor(0, 2), notice_at: vor(0, 20) },
  ];
};
const call = async (secret: string | null, body: unknown = {}) => {
  const res = await handler(new Request("http://f/x", { method: "POST", headers: secret ? { "x-cron-secret": secret } : {}, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};

Deno.test("Ohne oder mit falschem Geheimnis passiert nichts", async () => {
  reset();
  eq((await call(null)).status, 401, "ohne");
  eq((await call("falsch")).status, 401, "falsch");
  eq(mails.length, 0, "keine Mail"); eq(db.accounts.length, 5, "nichts gelöscht");
});
Deno.test("Trockenlauf zählt nur", async () => {
  reset();
  const r = await call("geheim", { dry_run: true });
  eq(r.status, 200, "ok"); eq(r.body.gemahnt, 1, "würde mahnen"); eq(r.body.geloescht, 1, "würde löschen"); eq(r.body.zurueckgesetzt, 1, "würde zurücksetzen");
  eq(mails.length, 0, "keine Mail"); eq(db.accounts.length, 5, "nichts gelöscht");
  eq((db.accounts.find((a) => a.id === "alt") as never as { inactive_notice_at?: string }).inactive_notice_at, undefined, "kein Vermerk");
});
Deno.test("Echter Lauf: mahnen, löschen, zurücksetzen, alle anderen unberührt", async () => {
  reset();
  const r = await call("geheim");
  eq(r.body.gemahnt, 1, "gemahnt"); eq(r.body.geloescht, 1, "gelöscht"); eq(r.body.zurueckgesetzt, 1, "zurückgesetzt"); eq(r.body.fehler, 0, "keine Fehler");
  eq(mails.length, 1, "eine Mail"); eq(mails[0].to, "alt@example.org", "an die Eltern");
  eq(mails[0].text.includes("24 Monaten") && mails[0].text.includes("/konto.html") && mails[0].text.includes("Hallo Alt"), true, "Mailtext");
  const konto = (id: string) => db.accounts.find((a) => a.id === id) as never as { inactive_notice_at?: string | null } | undefined;
  eq(typeof konto("alt")!.inactive_notice_at, "string", "Vermerk gesetzt");
  eq(konto("faellig"), undefined, "fälliges Konto weg");
  eq(db.profiles.some((p) => p.account_id === "faellig"), false, "Eltern und Kind weg");
  eq(db.decks.length, 0, "privates Set weg");
  eq(konto("aktiv-nach-mail")!.inactive_notice_at, null, "Vermerk zurückgesetzt");
  for (const id of ["neu", "gemahnt", "alt"]) eq(!!konto(id), true, id + " bleibt");
  eq(db.profiles.some((p) => p.id === "k-alt"), true, "Kind des gemahnten Kontos bleibt");
});
Deno.test("Mail-Fehler: kein Vermerk, nichts gelöscht; Kinder-Adressen werden nicht angeschrieben", async () => {
  reset(); mailFehler = true;
  const r = await call("geheim");
  eq(r.body.gemahnt, 0, "nicht gemahnt"); eq(r.body.fehler, 1, "Fehler gezählt");
  eq((db.accounts.find((a) => a.id === "alt") as never as { inactive_notice_at?: string }).inactive_notice_at, undefined, "kein Vermerk");
  reset(); db.emails["p-alt"] = "alt@vokabelheft.local";
  const r2 = await call("geheim");
  eq(r2.body.ohne_adresse, 1, "keine echte Adresse"); eq(mails.length, 0, "keine Mail");
});
Deno.test("Betreiber-Konten schließt die Datenbankfunktion aus; die Function löscht nur, was nach 30 Tagen noch inaktiv ist", async () => {
  reset(); db.inactive[3].notice_at = vor(0, 10);   // Frist noch nicht um
  const r = await call("geheim");
  eq(r.body.geloescht, 0, "nicht gelöscht"); eq(db.accounts.some((a) => a.id === "faellig"), true, "Konto bleibt");
});

Deno.test("Probe-Mail: nur mit Geheimnis, prüft die Adresse, meldet SMTP-Fehler, fasst keine Konten an", async () => {
  reset();
  eq((await call(null, { test_mail: "a@example.org" })).status, 401, "ohne Geheimnis");
  eq((await call("geheim", { test_mail: "kaputt" })).status, 400, "ungültige Adresse");
  const r = await call("geheim", { test_mail: "ich@example.org" });
  eq(r.status, 200, "ok"); eq(r.body.test_mail, true, "Probe");
  eq(mails.length, 1, "eine Mail"); eq(mails[0].to, "ich@example.org", "Empfänger"); eq(mails[0].text.startsWith("PROBE"), true, "als Probe gekennzeichnet");
  eq(db.accounts.length, 5, "keine Konten gelöscht"); eq((db.accounts.find((a) => a.id === "alt") as never as { inactive_notice_at?: string }).inactive_notice_at, undefined, "kein Vermerk");
  mailFehler = true;
  const e = await call("geheim", { test_mail: "ich@example.org" });
  eq(e.status, 500, "SMTP-Fehler wird gemeldet"); eq(String(e.body.error).includes("SMTP_HOST"), true, "Hinweis auf die Einstellungen");
});

Deno.test("F46b: nie bestätigte offene Anmeldungen werden gelöscht, im Trockenlauf nur gezählt", async () => {
  reset(); db.unconfirmed = [{ account_id: "neu" }];
  let r = await call("geheim", { dry_run: true });
  eq(r.body.unbestaetigt, 1, "würde löschen"); eq(db.accounts.some((a) => a.id === "neu"), true, "Konto bleibt im Trockenlauf");
  r = await call("geheim");
  eq(r.body.unbestaetigt, 1, "gelöscht"); eq(r.body.fehler, 0, "keine Fehler");
  eq(db.accounts.some((a) => a.id === "neu"), false, "Konto weg"); eq(db.profiles.some((p) => p.account_id === "neu"), false, "Person weg");
  eq(db.accounts.some((a) => a.id === "gemahnt"), true, "andere bleiben");
});
