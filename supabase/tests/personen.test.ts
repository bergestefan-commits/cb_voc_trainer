// Test der Edge Function "personen" (F43) mit einem Ersatz für supabase-js (fake-supabase.ts), ohne Netz und ohne Datenbank.
// Aufruf:  deno test --allow-env --allow-read --import-map=supabase/tests/personen-importmap.json supabase/tests/personen.test.ts
import { db } from "./fake-supabase.ts";

let handler: (r: Request) => Promise<Response> | Response = () => new Response("nicht gestartet");
(Deno as unknown as { serve: unknown }).serve = (h: typeof handler) => { handler = h; return {}; };
Deno.env.set("SUPABASE_URL", "http://fake"); Deno.env.set("SUPABASE_ANON_KEY", "anon"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service");
await import("../functions/personen/index.ts");

const A = "acc-a", B = "acc-b", S = "acc-s";
const reset = () => {
  db.users = []; db.seq = 0; db.createError = null; db.pending = [];
  db.accounts = [{ id: A, type: "family" }, { id: B, type: "family" }, { id: S, type: "single" }];
  db.profiles = [
    { id: "eltern-a", username: "eltern_a", display_name: "A", role: "parent", account_id: A },
    { id: "kind-a", username: "kind_a", display_name: "Ka", role: "kid", account_id: A },
    { id: "eltern-b", username: "eltern_b", display_name: "B", role: "parent", account_id: B },
    { id: "kind-b", username: "kind_b", display_name: "Kb", role: "kid", account_id: B },
    { id: "solo", username: "solo", display_name: "Solo", role: "parent", account_id: S },
  ];
};
const call = async (who: string | null, body: unknown) => {
  const res = await handler(new Request("http://f/personen", { method: "POST", headers: who ? { Authorization: "Bearer tok-" + who } : {}, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
const eq = (a: unknown, b: unknown, msg: string) => { if (a !== b) throw new Error(`${msg}: erwartet ${b}, ist ${a}`); };
const neu = { action: "kind_anlegen", display_name: "Mia", username: "mia", pin: "483915" };

Deno.test("Fremde (nicht angemeldet, falscher Token) werden abgewiesen", async () => {
  reset();
  eq((await call(null, neu)).status, 401, "ohne Login");
  eq((await call("unbekannt", neu)).status, 401, "falscher Token");
  eq(db.users.length, 0, "nichts angelegt");
});
Deno.test("Kinder dürfen nichts", async () => {
  reset();
  eq((await call("kind-a", neu)).status, 403, "Kind legt an");
  eq((await call("kind-a", { action: "pin_setzen", user_id: "kind-a", pin: "593726" })).status, 403, "Kind setzt PIN");
  eq((await call("kind-a", { action: "kind_entfernen", user_id: "kind-a" })).status, 403, "Kind entfernt sich");
  eq(db.users.length, 0, "nichts angelegt");
});
Deno.test("Eltern wirken nur auf das eigene Konto", async () => {
  reset();
  eq((await call("eltern-a", { action: "pin_setzen", user_id: "kind-b", pin: "593726" })).status, 403, "fremde PIN");
  eq((await call("eltern-a", { action: "kind_entfernen", user_id: "kind-b" })).status, 403, "fremdes Kind entfernen");
  eq((await call("eltern-a", { action: "kind_entfernen", user_id: "eltern-a" })).status, 403, "Elternteil entfernen");
  eq((await call("eltern-a", { action: "kind_entfernen", user_id: "keine-uuid" })).status, 403, "ungültige Id");
  eq(db.profiles.length, 5, "nichts gelöscht");
});
Deno.test("Kind anlegen: Prüfungen und app_metadata", async () => {
  reset();
  for (const bad of [{ ...neu, pin: "12345" }, { ...neu, pin: "12345a" }, { ...neu, username: "mi" }, { ...neu, username: "mia mia" }, { ...neu, display_name: " " }])
    eq((await call("eltern-a", bad)).status, 400, JSON.stringify(bad));
  const r = await call("eltern-a", neu);
  eq(r.status, 200, "gültig");
  const u = db.users[0];
  eq(u.email, "mia@vokabelheft.local", "E-Mail");
  eq(JSON.stringify(u.app_metadata), JSON.stringify({ account_id: A, role: "kid" }), "app_metadata");
  eq(u.password, "483915", "PIN als Passwort");
  eq((await call("eltern-a", neu)).status, 409, "doppelter Name im Konto");
  const dup = await call("eltern-b", neu);
  eq(dup.status, 409, "Name in anderem Konto vergeben"); eq(dup.body.code, "vergeben", "Code");
  eq(db.users.length, 1, "nur ein Benutzer");
});
Deno.test("Höchstens 6 Kinder pro Konto", async () => {
  reset();
  for (let i = 0; i < 5; i++) eq((await call("eltern-a", { ...neu, username: "kind" + i })).status, 200, "Kind " + i);   // plus kind_a = 6
  eq((await call("eltern-a", { ...neu, username: "zuviel" })).status, 409, "siebtes Kind");
  eq((await call("eltern-b", { ...neu, username: "anderes" })).status, 200, "anderes Konto unberührt");
});
Deno.test("PIN setzen und Kind entfernen im eigenen Konto", async () => {
  reset();
  eq((await call("eltern-a", { action: "pin_setzen", user_id: "kind-a", pin: "12" })).status, 400, "kurze PIN");
  const r = await call("eltern-a", { action: "kind_anlegen", display_name: "Mia", username: "mia", pin: "385916" });
  const id = r.body.user_id;
  eq((await call("eltern-a", { action: "pin_setzen", user_id: id, pin: "716294" })).status, 200, "PIN ändern");
  eq(db.users[0].password, "716294", "neue PIN");
  eq((await call("eltern-a", { action: "pin_setzen", user_id: id, pin: "7162948" })).status, 200, "7 Ziffern");
  eq((await call("eltern-a", { action: "pin_setzen", user_id: id, pin: "716294851" })).status, 400, "9 Ziffern");
  for (const weak of ["111111", "123456", "654321", "121212", "123123"]) {
    const w = await call("eltern-a", { action: "pin_setzen", user_id: id, pin: weak });
    eq(w.status, 422, "schwache PIN " + weak); eq(w.body.code, "pin_abgelehnt", "Code " + weak);
  }
  eq((await call("eltern-a", { action: "kind_entfernen", user_id: id })).status, 200, "entfernen");
  eq(db.users.length, 0, "Benutzer weg");
  eq((await call("eltern-a", { action: "gibtsnicht" })).status, 400, "unbekannte Aktion");
});
Deno.test("Einzelkonto darf keine Kinder anlegen", async () => {
  reset();
  const r = await call("solo", { ...neu, username: "solokind" });
  eq(r.status, 403, "Einzelkonto legt Kind an");
  eq(db.users.length, 0, "nichts angelegt");
});
Deno.test("F76: Fehler von createUser werden erklärt und protokolliert", async () => {
  reset();
  const logged: string[] = []; const orig = console.error; console.error = (...a: unknown[]) => { logged.push(a.join(" ")); };
  try {
    db.createError = { message: "Password is known to be weak", status: 422, code: "weak_password" };
    const w = await call("eltern-a", neu); eq(w.status, 422, "schwache PIN"); eq(w.body.code, "pin_abgelehnt", "Code PIN");
    db.createError = { message: "Database error creating new user", status: 500, code: "unexpected_failure" };
    const d = await call("eltern-a", neu); eq(d.status, 500, "Datenbankfehler"); eq(d.body.code, "db_abgelehnt", "Code Datenbank");
    db.createError = { message: "irgendwas" };
    eq((await call("eltern-a", neu)).body.code, "unbekannt", "unbekannter Fehler");
  } finally { console.error = orig; }
  eq(logged.length, 3, "drei Logeinträge");
  eq(logged.some((l) => l.includes("483915")), false, "PIN nicht im Log");
  eq(logged[0].includes("weak_password"), true, "Grund im Log");
});
Deno.test("F76: Kind braucht kid_pending, danach bleibt keine Zeile liegen", async () => {
  reset();
  eq((await call("eltern-a", neu)).status, 200, "anlegen");
  eq(db.pending.length, 0, "kid_pending aufgeräumt");
  db.createError = { message: "irgendwas" };
  await call("eltern-a", { ...neu, username: "lea" });
  eq(db.pending.length, 0, "nach Fehler aufgeräumt");
});

// ---------- F83: Konto löschen ----------
const kontoReset = () => {
  reset();
  db.profiles.push({ id: "eltern-a2", username: "eltern_a2", display_name: "A2", role: "parent", account_id: A },
    { id: "betreiber", username: "chef", display_name: "Chef", role: "parent", account_id: S, is_operator: true });
  db.decks = [{ id: "d-privat", owner_account: A, visibility: "private" }, { id: "d-geteilt", owner_account: A, visibility: "shared" },
    { id: "d-benannt", owner_account: A, visibility: "private" }, { id: "d-benutzt", owner_account: A, visibility: "private" }, { id: "d-fremd", owner_account: B, visibility: "private" }];
  db.shares = [{ deck_id: "d-benannt", account_id: B }]; db.blockDelete = ["d-benutzt"];
};
Deno.test("F83: Passwort nötig, Kinder und Betreiber geschützt", async () => {
  kontoReset();
  eq((await call("kind-a", { action: "konto_loeschen", password: "richtig" })).status, 403, "Kind");
  eq((await call("eltern-a", { action: "konto_loeschen", password: "falsch" })).status, 403, "falsches Passwort");
  eq((await call("eltern-a", { action: "konto_loeschen", password: "" })).status, 400, "ohne Passwort");
  eq((await call("betreiber", { action: "konto_loeschen", password: "richtig" })).status, 403, "Betreiber");
  eq(db.profiles.length, 7, "nichts gelöscht");
});
Deno.test("F83: Info zeigt Kinder und ob letzte Person", async () => {
  kontoReset();
  const r = await call("eltern-a", { action: "konto_info" });
  eq(r.body.kinder, 1, "Kinder"); eq(r.body.eltern, 2, "Eltern"); eq(r.body.letzter, false, "nicht letzter");
  db.profiles = db.profiles.filter((p) => p.id !== "eltern-a2");
  eq((await call("eltern-a", { action: "konto_info" })).body.letzter, true, "letzter");
});
Deno.test("F83: Weitere Eltern vorhanden, nur die eigene Person geht", async () => {
  kontoReset();
  const r = await call("eltern-a", { action: "konto_loeschen", password: "richtig" });
  eq(r.status, 200, "ok"); eq(r.body.ganz, false, "nicht ganz");
  eq(db.profiles.some((p) => p.id === "eltern-a"), false, "Person weg");
  eq(db.profiles.some((p) => p.id === "kind-a"), true, "Kind bleibt");
  eq(db.accounts.some((a) => a.id === A), true, "Konto bleibt");
  eq(db.decks.length, 5, "Sets bleiben");
});
Deno.test("F83: Letzter Elternteil löscht Konto, Kinder und Sets", async () => {
  kontoReset();
  db.profiles = db.profiles.filter((p) => p.id !== "eltern-a2");
  const r = await call("eltern-a", { action: "konto_loeschen", password: "richtig" });
  eq(r.status, 200, "ok"); eq(r.body.ganz, true, "ganz"); eq(r.body.kinder, 1, "Kinderzahl");
  eq(db.profiles.some((p) => p.account_id === A), false, "alle Personen weg");
  eq(db.accounts.some((a) => a.id === A), false, "Konto weg");
  const own = (id: string) => db.decks.find((d) => d.id === id)?.owner_account;
  eq(own("d-privat"), undefined, "privates Set gelöscht");
  eq(own("d-geteilt"), S, "geteiltes Set an Betreiber");
  eq(own("d-benannt"), S, "weitergegebenes Set an Betreiber");
  eq(own("d-benutzt"), S, "noch benutztes Set an Betreiber");
  eq(own("d-fremd"), B, "fremdes Set unberührt");
  eq(db.profiles.some((p) => p.id === "eltern-b"), true, "andere Familie unberührt");
});

// ---------- F44: Datenexport ----------
const exportReset = () => {
  kontoReset();
  db.profiles[0] = { ...db.profiles[0], consent_at: "2026-12-22T10:00:00Z", consent_version: "2026-12-22" } as never;
  db.accounts = db.accounts.map((a) => ({ ...a, name: "Konto " + a.id, plan: "beta", created_at: "2026-01-01" }));
  db.tables = {
    progress: [{ user_id: "kind-a", word_id: "w1", direction: "recall", box: 3 }, { user_id: "kind-b", word_id: "w9", direction: "recall", box: 5 },
      ...Array.from({ length: 1500 }, (_, i) => ({ user_id: "eltern-a", word_id: "x" + i, direction: "recognize", box: 1 }))],
    practice_days: [{ profile_id: "kind-a", datum: "2026-12-01", words: 10 }],
    deck_days: [{ profile_id: "kind-a", datum: "2026-12-01", deck_id: "d-privat", words: 10, points: 100 }],
    badges: [{ profile_id: "kind-a", badge_key: "streak_7" }],
    deck_access: [{ user_id: "kind-a", deck_id: "d-privat" }],
    rank_group_members: [{ group_id: "g1", profile_id: "kind-a", added_at: "2026-12-02" }],
    rank_groups: [{ id: "g1", name: "Familie A", deck_id: null }],
    vocab: [{ id: "u1-cat", deck: "d-privat", unit: "U1", en: "cat", de: "Katze", hint: null, example: "A cat." }, { id: "f-1", deck: "d-fremd", unit: "U", en: "x", de: "y" }],
  };
};
Deno.test("F44: Export nur für Eltern, nicht für Betreiber, nicht ohne Login", async () => {
  exportReset();
  eq((await call(null, { action: "daten_export" })).status, 401, "ohne Login");
  eq((await call("kind-a", { action: "daten_export" })).status, 403, "Kind");
  eq((await call("betreiber", { action: "daten_export" })).status, 403, "Betreiber");
});
Deno.test("F44: Export enthält nur das eigene Konto, ohne Passwörter, mit allen Seiten", async () => {
  exportReset();
  const r = await call("eltern-a", { action: "daten_export" });
  eq(r.status, 200, "ok");
  const e = r.body.export;
  eq(e.konto.id, A, "Konto");
  eq(e.personen.length, 3, "drei Personen (Eltern, Kind, weitere Eltern)");
  const me = e.personen.find((p: { benutzername?: string }) => p.benutzername === "eltern_a");
  eq(me.email, "eltern-a@mail.de", "eigene E-Mail");
  eq(me.einwilligung_version, "2026-12-22", "Version");
  eq(me.lernstand.length, 1500, "mehr als 1000 Zeilen werden seitenweise geholt");
  eq("user_id" in me.lernstand[0], false, "user_id nicht doppelt");
  const kind = e.personen.find((p: { benutzername?: string }) => p.benutzername === "kind_a");
  eq(kind.email, null, "Kinder-Adresse nicht ausgegeben");
  eq(kind.lernstand.length, 1, "Kind Lernstand"); eq(kind.lernstand[0].word_id, "w1", "richtiges Wort");
  eq(kind.abzeichen[0].badge_key, "streak_7", "Abzeichen"); eq(kind.sets_zugewiesen[0], "d-privat", "Zuweisung");
  eq(kind.ranglisten[0].name, "Familie A", "Rangliste");
  const andere = e.personen.find((p: { anzeigename?: string }) => p.anzeigename === "A2");
  eq(andere.lernstand, undefined, "weitere Eltern nur mit Namen");
  eq(e.sets.length, 4, "eigene Sets"); eq(e.sets.find((s: { id: string }) => s.id === "d-privat").vokabeln[0].deutsch, "Katze", "Vokabeln");
  const text = JSON.stringify(e);
  eq(text.includes("kind-b") || text.includes("w9") || text.includes("d-fremd"), false, "nichts aus anderen Konten");
  eq(/"[a-z_]*(password|pin|hash|nonce)[a-z_]*"\s*:/i.test(text), false, "keine Geheimnisse");
});
