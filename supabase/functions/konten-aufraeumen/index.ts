// Supabase Edge Function "konten-aufraeumen" (F44b): inaktive Konten erinnern und löschen.
// Wird täglich von GitHub Actions (.github/workflows/konten-aufraeumen.yml) aufgerufen, nicht vom Browser.
// Zugriff nur mit dem Geheimnis im Header x-cron-secret (Secret CRON_SECRET), deshalb mit --no-verify-jwt veröffentlichen.
// Ablauf je Konto (Regeln in _shared/inaktiv.ts): 24 Monate ohne Anmeldung/Übung -> Erinnerungs-E-Mail an alle Eltern,
// 30 Tage danach Löschung (gleicher Code wie "Konto löschen", _shared/konto.ts). Aktivität nach der Mail setzt zurück.
// Betreiber-Konten werden nie angefasst (die Datenbankfunktion inactive_accounts() schließt sie aus).
// F46b: Außerdem werden Konten aus der offenen Registrierung gelöscht, deren E-Mail nach 7 Tagen nicht bestätigt ist
// (unconfirmed_signups(), migration-offene-registrierung.sql). Ohne die Migration wird dieser Schritt übersprungen.
// Body (optional): { "dry_run": true } zählt nur, schickt nichts und löscht nichts.
//                  { "test_mail": "adresse@beispiel.de" } schickt nur eine Probe-Mail (prüft die SMTP-Einstellungen), sonst nichts.
// Secrets: CRON_SECRET, SMTP_HOST, SMTP_PORT (465), SMTP_USER, SMTP_PASS, SMTP_FROM, SITE_URL.
// Je Lauf höchstens MAX_MAILS Mails und MAX_LOESCHEN Löschungen (Sicherung gegen Fehler in den Regeln).
// Im Log stehen nur Konto-Ids und Zahlen, keine Namen und keine Adressen.

import { createClient } from "npm:@supabase/supabase-js@2";
import { entscheide, loeschtag } from "../_shared/inaktiv.ts";
import { kontoGanzLoeschen } from "../_shared/konto.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const MAX_MAILS = 50, MAX_LOESCHEN = 20;
const KID_DOMAIN = Deno.env.get("KIDS_EMAIL_DOMAIN") ?? "vokabelheft.local";

type Mailer = (to: string, subject: string, text: string) => Promise<void>;
// Tests setzen globalThis.__vhSendMail; sonst SMTP (United Domains: smtps.udag.de, Port 465)
async function smtpSend(to: string, subject: string, text: string) {
  const nodemailer = (await import("npm:nodemailer@6.9.16")).default;
  const port = Number(Deno.env.get("SMTP_PORT") ?? "465");
  const t = nodemailer.createTransport({ host: Deno.env.get("SMTP_HOST"), port, secure: port === 465,
    auth: { user: Deno.env.get("SMTP_USER"), pass: Deno.env.get("SMTP_PASS") } });
  await t.sendMail({ from: Deno.env.get("SMTP_FROM"), to, subject, text });
}
const sender = (): Mailer => (globalThis as unknown as { __vhSendMail?: Mailer }).__vhSendMail ?? smtpSend;

const datum = (d: Date) => d.toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" });
export function mailText(name: string, tag: Date, site: string) {
  return `Hallo ${name},

dein Vokabelheft-Konto wurde seit über 24 Monaten nicht benutzt: Niemand hat sich angemeldet oder geübt.
Deshalb löschen wir es am ${datum(tag)}, mit allen Kinder-Zugängen, dem Lernstand und deinen eigenen Sets.

Möchtest du es behalten? Dann melde dich vor dem ${datum(tag)} einmal an: ${site}/admin.html
Möchtest du vorher eine Kopie deiner Daten? Auf ${site}/konto.html gibt es unter „Meine Daten“ einen Download.
Wenn das Konto gelöscht werden soll, musst du nichts tun.

Dein Vokabelheft
`;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Nur POST." }, 405);
  const secret = Deno.env.get("CRON_SECRET") ?? "";
  if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ error: "Nicht erlaubt." }, 401);
  let body: { dry_run?: boolean; test_mail?: unknown } = {};
  try { body = await req.json(); } catch { /* leerer Body ist in Ordnung */ }
  const dry = body.dry_run === true;
  const site = (Deno.env.get("SITE_URL") ?? "https://vokabeltrainer.stefanberge.com").replace(/\/$/, "");

  // Probe-Mail: prüft SMTP-Secrets und Absender, ohne ein Konto anzufassen
  if (body.test_mail !== undefined) {
    const to = String(body.test_mail).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) return json({ error: "Keine gültige E-Mail-Adresse." }, 400);
    try {
      await sender()(to, "Probe: Erinnerungs-Mail des Vokabelhefts", "PROBE (kein echter Fall)\n\n" + mailText("Probe", loeschtag(new Date()), site));
    } catch (e) {
      console.error("konten_aufraeumen: Probe-Mail", JSON.stringify({ message: String((e as Error).message) }));
      return json({ error: "Die Probe-Mail konnte nicht gesendet werden. Prüfe SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS und SMTP_FROM.", detail: String((e as Error).message).slice(0, 200) }, 500);
    }
    return json({ ok: true, test_mail: true, fehler: 0 });
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: zeilen, error } = await admin.rpc("inactive_accounts");
  if (error) { console.error("konten_aufraeumen: inactive_accounts", JSON.stringify({ message: error.message })); return json({ error: "Abfrage fehlgeschlagen (Migration migration-inaktive-konten.sql ausgeführt?)." }, 500); }

  const jetzt = new Date();
  const out = { ok: true, dry_run: dry, gemahnt: 0, zurueckgesetzt: 0, geloescht: 0, unbestaetigt: 0, ohne_adresse: 0, fehler: 0 };
  const send = sender();
  // F146a: Antwortverlauf nach 12 Monaten löschen (fehlt die Migration, ist das kein Fehler)
  if (!dry) {
    const v = await admin.rpc("purge_answer_log");
    if (v.error) console.error("konten_aufraeumen: purge_answer_log", JSON.stringify({ message: v.error.message }));
    else console.log("konten_aufraeumen: Antwortverlauf gelöscht", JSON.stringify({ zeilen: v.data }));
  }
  for (const z of (zeilen ?? []) as { account_id: string; last_activity: string | null; notice_at: string | null }[]) {
    const aktion = entscheide(z, jetzt);
    if (aktion === "nichts" || aktion === "warten") continue;
    try {
      if (aktion === "zuruecksetzen") {
        if (!dry) await admin.from("accounts").update({ inactive_notice_at: null }).eq("id", z.account_id);
        out.zurueckgesetzt++;
      } else if (aktion === "mahnen") {
        if (out.gemahnt >= MAX_MAILS) continue;
        const { data: eltern } = await admin.from("profiles").select("id,display_name").eq("account_id", z.account_id).eq("role", "parent");
        const tag = loeschtag(jetzt);
        let gesendet = 0, adressen = 0;
        for (const p of eltern ?? []) {
          const { data: u } = await admin.auth.admin.getUserById(p.id);
          const mail = u?.user?.email;
          if (!mail || mail.toLowerCase().endsWith("." + KID_DOMAIN.split(".").pop()) || mail.toLowerCase().endsWith("@" + KID_DOMAIN)) continue;
          adressen++;
          if (dry) { gesendet++; continue; }
          try { await send(mail, "Dein Vokabelheft-Konto wird bald gelöscht", mailText(p.display_name, tag, site)); gesendet++; }
          catch (e) { console.error("konten_aufraeumen: Mail", JSON.stringify({ konto: z.account_id, message: String((e as Error).message) })); }
        }
        if (!adressen) { out.ohne_adresse++; continue; }
        if (!gesendet) { out.fehler++; continue; }   // keine Mail raus: nichts vermerken, nächster Lauf versucht es wieder
        if (!dry) await admin.from("accounts").update({ inactive_notice_at: jetzt.toISOString() }).eq("id", z.account_id);
        out.gemahnt++;
      } else if (aktion === "loeschen") {
        if (out.geloescht >= MAX_LOESCHEN) continue;
        if (dry) { out.geloescht++; continue; }
        const r = await kontoGanzLoeschen(admin, z.account_id, "konten_aufraeumen");
        if (r.ok) { out.geloescht++; console.log("konten_aufraeumen: gelöscht", JSON.stringify({ konto: z.account_id })); } else out.fehler++;
      }
    } catch (e) {
      out.fehler++;
      console.error("konten_aufraeumen: Fehler", JSON.stringify({ konto: z.account_id, message: String((e as Error).message) }));
    }
  }

  // F46b: nie bestätigte offene Anmeldungen
  const offen = await admin.rpc("unconfirmed_signups");
  const offenFehler = offen.error as { code?: string; message: string } | null;
  if (offenFehler) {
    if (offenFehler.code !== "PGRST202" && offenFehler.code !== "42883") {
      out.fehler++;
      console.error("konten_aufraeumen: unconfirmed_signups", JSON.stringify({ message: offenFehler.message }));
    }
  } else {
    for (const z of ((offen.data ?? []) as { account_id: string }[]).slice(0, MAX_LOESCHEN)) {
      if (dry) { out.unbestaetigt++; continue; }
      try {
        const r = await kontoGanzLoeschen(admin, z.account_id, "konten_aufraeumen");
        if (r.ok) { out.unbestaetigt++; console.log("konten_aufraeumen: unbestätigt gelöscht", JSON.stringify({ konto: z.account_id })); } else out.fehler++;
      } catch (e) {
        out.fehler++;
        console.error("konten_aufraeumen: Fehler", JSON.stringify({ konto: z.account_id, message: String((e as Error).message) }));
      }
    }
  }
  return json(out);
});
