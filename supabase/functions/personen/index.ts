// Supabase Edge Function "personen" (F43)
// Legt Kinder an, setzt ihre PIN und entfernt sie. Das geht nur mit dem Service-Schlüssel, den der Browser nie sieht.
// Aufrufen darf nur ein Elternteil (profiles.role = 'parent'); es wirkt immer nur auf das eigene Konto.
// Die E-Mail eines Kindes ist <benutzername>@vokabelheft.local (kein echtes Postfach, keine Bestätigung).
// F76: Der Trigger erkennt das Kind an einer Zeile in kid_pending plus user_metadata.kid_nonce (app_metadata kommt zu spät an).
// Kinder werden mit app_metadata {account_id, role:'kid'} angelegt; nur daran erkennt der Datenbank-Trigger handle_new_user()
// einen Benutzer, der ohne Einladungscode angelegt werden darf. Gespeichert wird keine PIN im Klartext (Supabase hasht das Passwort).
//
// Aktionen (POST, JSON): { action: "kind_anlegen", display_name, username, pin } | { action: "pin_setzen", user_id, pin }
//                        | { action: "kind_entfernen", user_id }
//                        | { action: "konto_info" } | { action: "konto_loeschen", password } (F83)
//                        | { action: "daten_export" } (F44: alle Daten des eigenen Kontos als JSON, ohne Passwörter/PINs; nicht für Betreiber-Konten)
// Antwort: { ok: true, ... } oder { error: "Text" } mit passendem Status.

import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Gleiche Werte wie in js/shared/rules.js (MAX_KINDER, usernameOk, pinOk). Bei Änderungen beide anpassen.
const MAX_KINDER = 6;
const EMAIL_DOMAIN = Deno.env.get("KIDS_EMAIL_DOMAIN") ?? "vokabelheft.local";
const usernameOk = (s: string) => /^[a-z0-9_]{3,20}$/.test(s);
const pinOk = (s: string) => /^[0-9]{6,8}$/.test(s);
// F25: wie pinWeak() in rules.js (eine Ziffer, Folgen, Wiederholung von 2 oder 3 Ziffern, kleine Liste)
const PIN_WEAK = ["112233", "123321", "102030", "11223344", "1234567", "12345678"];
const pinWeak = (s: string) => {
  if (PIN_WEAK.includes(s)) return true;
  const d = [...s].map(Number);
  if (d.every((x, i) => i === 0 || x - d[i - 1] === 1) || d.every((x, i) => i === 0 || d[i - 1] - x === 1)) return true;
  return [1, 2, 3].some((p) => d.every((x, i) => i < p || x === d[i - p]));
};
const PIN_HINT = "Die PIN muss aus 6 bis 8 Ziffern bestehen.";
const PIN_WEAK_HINT = "Diese PIN ist zu leicht zu erraten. Nimm bitte eine andere.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Nur POST." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) return json({ error: "Bitte melde dich an." }, 401);

  // 1. Wer ruft auf? Mit dem Login der aufrufenden Person (RLS gilt), nicht mit dem Service-Schlüssel.
  const caller = createClient(url, req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: u, error: uerr } = await caller.auth.getUser();
  if (uerr || !u?.user) return json({ error: "Bitte melde dich an." }, 401);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: me } = await admin.from("profiles").select("id,role,account_id,is_operator").eq("id", u.user.id).maybeSingle();
  if (!me || me.role !== "parent") return json({ error: "Nur für Eltern." }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage." }, 400); }
  const action = String(body.action ?? "");

  // Ziel muss ein Kind im eigenen Konto sein
  const ownKid = async (id: unknown) => {
    if (typeof id !== "string" || !UUID.test(id)) return null;
    const { data } = await admin.from("profiles").select("id,username,display_name,role,account_id").eq("id", id).maybeSingle();
    return data && data.account_id === me.account_id && data.role === "kid" ? data : null;
  };

  if (action === "kind_anlegen") {
    const username = String(body.username ?? "").trim().toLowerCase();
    const pin = String(body.pin ?? "");
    const name = String(body.display_name ?? "").trim().slice(0, 40);
    if (!name) return json({ error: "Bitte gib einen Namen an." }, 400);
    if (!usernameOk(username)) return json({ error: "Der Benutzername darf 3 bis 20 Zeichen haben: Kleinbuchstaben, Ziffern und _." }, 400);
    if (!pinOk(pin)) return json({ error: PIN_HINT }, 400);
    if (pinWeak(pin)) return json({ error: PIN_WEAK_HINT, code: "pin_abgelehnt" }, 422);
    const { data: acc } = await admin.from("accounts").select("type").eq("id", me.account_id).maybeSingle();
    if (!acc || acc.type !== "family") return json({ error: "Ein Einzelkonto hat keine Kinder. Dafür brauchst du ein Familienkonto." }, 403);
    const { count } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("account_id", me.account_id).eq("role", "kid");
    if ((count ?? 0) >= MAX_KINDER) return json({ error: `Du kannst höchstens ${MAX_KINDER} Kinder anlegen.` }, 409);
    const { data: taken } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
    if (taken) return json({ error: "Dieser Benutzername ist schon vergeben.", code: "vergeben" }, 409);
    // F76: Der Auth-Dienst setzt app_metadata erst nach dem Insert in auth.users, der Trigger sieht sie dann noch nicht.
    // Darum vorher in kid_pending anmelden (nur Service-Schlüssel) und ein Einmal-Kennzeichen als user_metadata mitgeben.
    const email = `${username}@${EMAIL_DOMAIN}`, nonce = crypto.randomUUID();
    await admin.from("kid_pending").delete().eq("email", email);
    const pend = await admin.from("kid_pending").insert({ email, nonce, account_id: me.account_id });
    if (pend.error) {
      console.error("kind_anlegen: kid_pending fehlgeschlagen (migration-registrierung.sql nicht ausgeführt?)", JSON.stringify({ code: pend.error.code ?? null, message: pend.error.message }));
      return json({ error: "Das Anlegen ist noch nicht eingerichtet. Bitte melde das Stefan (Fehlercode kid_pending).", code: "kid_pending" }, 500);
    }
    const { data, error } = await admin.auth.admin.createUser({
      email, password: pin, email_confirm: true,
      app_metadata: { account_id: me.account_id, role: "kid" }, user_metadata: { display_name: name, kid_nonce: nonce },
    });
    if (error || !data?.user) await admin.from("kid_pending").delete().eq("email", email);
    if (error || !data?.user) {
      // F76: den echten Grund ins Log der Function schreiben (Dashboard > Edge Functions > personen > Logs), nie die PIN
      const ex = error as { status?: number; code?: string } | null;
      const info = { status: ex?.status ?? null, code: ex?.code ?? null, message: error?.message ?? "kein Benutzer zurückgegeben" };
      console.error("kind_anlegen: createUser fehlgeschlagen", JSON.stringify({ username, ...info }));
      const msg = info.message, code = String(info.code ?? "");
      if (/already|registered|exists|duplicate|unique/i.test(msg) || code === "email_exists") return json({ error: "Dieser Benutzername ist schon vergeben.", code: "vergeben" }, 409);
      if (code === "weak_password" || /password/i.test(msg)) return json({ error: "Diese PIN ist zu einfach oder nicht erlaubt. Nimm bitte eine andere PIN mit 6 bis 8 Ziffern.", code: "pin_abgelehnt" }, 422);
      if (code === "email_address_invalid" || /email/i.test(msg)) return json({ error: "Der Benutzername wurde abgelehnt. Nimm bitte einen anderen.", code: "name_abgelehnt" }, 422);
      if (/database error/i.test(msg) || code === "unexpected_failure") return json({ error: "Die Datenbank hat das Anlegen abgelehnt. Bitte melde das Stefan (Fehlercode db_abgelehnt).", code: "db_abgelehnt" }, 500);
      return json({ error: "Das Kind konnte nicht angelegt werden. Versuch es später noch einmal.", code: "unbekannt" }, 500);
    }
    return json({ ok: true, user_id: data.user.id, username });
  }

  if (action === "pin_setzen") {
    const pin = String(body.pin ?? "");
    if (!pinOk(pin)) return json({ error: PIN_HINT }, 400);
    if (pinWeak(pin)) return json({ error: PIN_WEAK_HINT, code: "pin_abgelehnt" }, 422);
    const kid = await ownKid(body.user_id);
    if (!kid) return json({ error: "Dieses Kind gehört nicht zu deinem Konto." }, 403);
    const { error } = await admin.auth.admin.updateUserById(kid.id, { password: pin });
    return error ? json({ error: "Die PIN konnte nicht geändert werden." }, 500) : json({ ok: true });
  }

  if (action === "kind_entfernen") {
    const kid = await ownKid(body.user_id);
    if (!kid) return json({ error: "Dieses Kind gehört nicht zu deinem Konto." }, 403);
    const { error } = await admin.auth.admin.deleteUser(kid.id);   // Profil, Lernstand, Punkte, Abzeichen gehen per on delete cascade mit
    return error ? json({ error: "Das Kind konnte nicht entfernt werden." }, 500) : json({ ok: true });
  }

  // F83: Konto löschen. Gibt es noch weitere Eltern im Konto, geht nur die eigene Person. Der letzte Elternteil löscht das ganze Konto
  // samt Kindern. Betreiber können sich hier nicht löschen (das ginge sonst versehentlich).
  const kontoZahlen = async () => {
    const { count: kids } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("account_id", me.account_id).eq("role", "kid");
    const { count: parents } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("account_id", me.account_id).eq("role", "parent");
    return { kinder: kids ?? 0, eltern: parents ?? 0 };
  };
  if (action === "konto_info") {
    const z = await kontoZahlen();
    return json({ ok: true, ...z, letzter: z.eltern <= 1, betreiber: !!me.is_operator });
  }
  if (action === "konto_loeschen") {
    if (me.is_operator) return json({ error: "Das Betreiber-Konto kann hier nicht gelöscht werden." }, 403);
    const password = String(body.password ?? "");
    if (!password || !u.user.email) return json({ error: "Bitte gib dein Passwort ein." }, 400);
    // Passwort prüfen: eine Anmeldung mit einem frischen Client, ohne Sitzung zu speichern
    const checker = createClient(url, req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: perr } = await checker.auth.signInWithPassword({ email: u.user.email, password });
    if (perr) return json({ error: "Das Passwort stimmt nicht.", code: "passwort" }, 403);
    const z = await kontoZahlen();
    if (z.eltern > 1) {
      const { error } = await admin.auth.admin.deleteUser(me.id);   // Profil, Ranglisten-Mitgliedschaften usw. gehen per cascade mit
      if (error) { console.error("konto_loeschen: Person", JSON.stringify({ message: error.message })); return json({ error: "Das Konto konnte nicht gelöscht werden." }, 500); }
      return json({ ok: true, ganz: false });
    }
    // Letzter Elternteil: erst die Kinder, dann die Sets des Kontos, dann die Person, zuletzt das Konto selbst.
    const { data: kids } = await admin.from("profiles").select("id").eq("account_id", me.account_id).eq("role", "kid");
    for (const k of kids ?? []) {
      const { error } = await admin.auth.admin.deleteUser(k.id);
      if (error) { console.error("konto_loeschen: Kind", JSON.stringify({ message: error.message })); return json({ error: "Das Konto konnte nicht vollständig gelöscht werden. Nichts weiter ist passiert; versuch es noch einmal." }, 500); }
    }
    // Sets: private ohne Mitnutzer werden gelöscht. Geteilte (für alle freigegeben, Premium oder an Familien weitergegeben)
    // gehen an das Betreiber-Konto, damit der Lernstand anderer Familien nicht verschwindet.
    const { data: decks } = await admin.from("decks").select("id,visibility").eq("owner_account", me.account_id);
    const { data: shares } = await admin.from("deck_shares").select("deck_id").in("deck_id", (decks ?? []).map((d: { id: string }) => d.id));
    const sharedIds = new Set((shares ?? []).map((x: { deck_id: string }) => x.deck_id));
    const { data: op } = await admin.from("profiles").select("account_id").eq("is_operator", true).limit(1).maybeSingle();
    for (const d of decks ?? []) {
      const toOp = () => admin.from("decks").update({ owner_account: op!.account_id }).eq("id", d.id);
      const canMove = !!op?.account_id && op.account_id !== me.account_id;
      let r = (d.visibility !== "private" || sharedIds.has(d.id)) && canMove ? await toOp() : await admin.from("decks").delete().eq("id", d.id);
      // Der Datenbank-Wächter lehnt das Löschen ab, wenn eine andere Familie das Set noch lernt: dann geht es an den Betreiber
      if (r.error && r.error.code === "23503" && canMove) r = await toOp();
      if (r.error) { console.error("konto_loeschen: Set", JSON.stringify({ id: d.id, message: r.error.message })); return json({ error: "Die Sets des Kontos konnten nicht aufgeräumt werden. Versuch es noch einmal." }, 500); }
    }
    const { error: uerr2 } = await admin.auth.admin.deleteUser(me.id);
    if (uerr2) { console.error("konto_loeschen: Person", JSON.stringify({ message: uerr2.message })); return json({ error: "Das Konto konnte nicht gelöscht werden." }, 500); }
    const { error: aerr } = await admin.from("accounts").delete().eq("id", me.account_id);
    if (aerr) console.error("konto_loeschen: Konto-Zeile", JSON.stringify({ message: aerr.message }));
    return json({ ok: true, ganz: true, kinder: z.kinder });
  }

  // F44: Datenexport (Art. 15 und 20 DSGVO). Alle Daten des eigenen Kontos: Konto, Personen (ohne Hashes), Lernstand, Übungstage, Punkte,
  // Abzeichen, Set-Zuweisungen, Ranglisten, eigene Sets mit Vokabeln. Von weiteren Eltern im Konto nur der Name (deren Daten gehören ihnen).
  // Betreiber-Konten sind ausgenommen. Die Datei baut der Browser; hier wird nichts gespeichert.
  if (action === "daten_export") {
    if (me.is_operator) return json({ error: "Für das Betreiber-Konto gibt es keinen Export." }, 403);
    const PAGE = 1000;
    // Supabase liefert höchstens 1000 Zeilen je Anfrage: seitenweise holen, mit festem Sortierschlüssel
    const alle = async (table: string, col: string, ids: string[], order: string[]) => {
      if (!ids.length) return [];
      const rows: Record<string, unknown>[] = [];
      for (let from = 0; ; from += PAGE) {
        let q = admin.from(table).select("*").in(col, ids);
        for (const o of order) q = q.order(o);
        const { data, error } = await q.range(from, from + PAGE - 1);
        if (error) throw new Error(table + ": " + error.message);
        rows.push(...(data ?? []));
        if (!data || data.length < PAGE) break;
      }
      return rows;
    };
    const drop = (rows: Record<string, unknown>[], key: string) => rows.map((r) => { const c = { ...r }; delete c[key]; return c; });
    try {
      const { data: konto } = await admin.from("accounts").select("id,type,name,plan,created_at").eq("id", me.account_id).maybeSingle();
      const { data: leute } = await admin.from("profiles").select("*").eq("account_id", me.account_id);
      const personen: Record<string, unknown>[] = [];
      for (const p of leute ?? []) {
        if (p.role === "parent" && p.id !== me.id) { personen.push({ rolle: "parent", anzeigename: p.display_name, hinweis: "Weitere erwachsene Person im Konto. Ihre Daten gehören ihr und sind hier nicht enthalten." }); continue; }
        const [fortschritt, tage, setTage, abzeichen, zuweisung, gruppen] = await Promise.all([
          alle("progress", "user_id", [p.id], ["word_id", "direction"]),
          alle("practice_days", "profile_id", [p.id], ["datum"]),
          alle("deck_days", "profile_id", [p.id], ["datum", "deck_id"]),
          alle("badges", "profile_id", [p.id], ["badge_key"]),
          alle("deck_access", "user_id", [p.id], ["deck_id"]),
          alle("rank_group_members", "profile_id", [p.id], ["group_id"]),
        ]);
        const gids = gruppen.map((g) => String(g.group_id));
        const gr = gids.length ? await alle("rank_groups", "id", gids, ["id"]) : [];
        let email: string | null = null;
        if (p.id === me.id) email = u.user.email ?? null;   // Kinder haben nur eine technische Adresse, die nicht ausgegeben wird
        personen.push({
          rolle: p.role, anzeigename: p.display_name, benutzername: p.username, email,
          avatar: p.avatar ?? null, farbe: p.theme ?? null, titel: p.title ?? null,
          einwilligung_am: p.consent_at ?? null, einwilligung_version: p.consent_version ?? null,
          sets_zugewiesen: zuweisung.map((z) => z.deck_id),
          lernstand: drop(fortschritt, "user_id"), uebungstage: drop(tage, "profile_id"), punkte_je_set_und_tag: drop(setTage, "profile_id"),
          abzeichen: drop(abzeichen, "profile_id"),
          ranglisten: gr.map((g) => ({ name: g.name, set: g.deck_id ?? null, mitglied_seit: gruppen.find((m) => m.group_id === g.id)?.added_at ?? null })),
        });
      }
      const { data: decks } = await admin.from("decks").select("*").eq("owner_account", me.account_id);
      const sets = [];
      for (const d of decks ?? []) {
        const vokabeln = await alle("vocab", "deck", [d.id], ["id"]);
        const { count: geteilt } = await admin.from("deck_shares").select("deck_id", { count: "exact", head: true }).eq("deck_id", d.id);
        sets.push({ id: d.id, name: d.name, sprache: d.lang_name, sichtbarkeit: d.visibility, an_familien_weitergegeben: geteilt ?? 0,
          vokabeln: vokabeln.map((v) => ({ id: v.id, unit: v.unit, fremdsprache: v.en, deutsch: v.de, hinweis: v.hint ?? null, beispielsatz: v.example ?? null })) });
      }
      return json({ ok: true, export: { erstellt_am: new Date().toISOString(), hinweis: "Alle Daten deines Vokabelheft-Kontos. Passwörter und PINs werden nicht gespeichert und sind nicht enthalten.", konto, personen, sets } });
    } catch (e) {
      console.error("daten_export:", JSON.stringify({ message: String((e as Error).message) }));
      return json({ error: "Die Daten konnten gerade nicht gesammelt werden. Versuch es später noch einmal." }, 500);
    }
  }

  return json({ error: "Unbekannte Aktion." }, 400);
});
