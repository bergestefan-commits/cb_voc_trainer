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
const neu = { action: "kind_anlegen", display_name: "Mia", username: "mia", pin: "123456" };

Deno.test("Fremde (nicht angemeldet, falscher Token) werden abgewiesen", async () => {
  reset();
  eq((await call(null, neu)).status, 401, "ohne Login");
  eq((await call("unbekannt", neu)).status, 401, "falscher Token");
  eq(db.users.length, 0, "nichts angelegt");
});
Deno.test("Kinder dürfen nichts", async () => {
  reset();
  eq((await call("kind-a", neu)).status, 403, "Kind legt an");
  eq((await call("kind-a", { action: "pin_setzen", user_id: "kind-a", pin: "654321" })).status, 403, "Kind setzt PIN");
  eq((await call("kind-a", { action: "kind_entfernen", user_id: "kind-a" })).status, 403, "Kind entfernt sich");
  eq(db.users.length, 0, "nichts angelegt");
});
Deno.test("Eltern wirken nur auf das eigene Konto", async () => {
  reset();
  eq((await call("eltern-a", { action: "pin_setzen", user_id: "kind-b", pin: "654321" })).status, 403, "fremde PIN");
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
  eq(u.password, "123456", "PIN als Passwort");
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
  const r = await call("eltern-a", { action: "kind_anlegen", display_name: "Mia", username: "mia", pin: "111111" });
  const id = r.body.user_id;
  eq((await call("eltern-a", { action: "pin_setzen", user_id: id, pin: "222222" })).status, 200, "PIN ändern");
  eq(db.users[0].password, "222222", "neue PIN");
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
  eq(logged.some((l) => l.includes("123456")), false, "PIN nicht im Log");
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
