// F13: Test der CORS-Liste (supabase/functions/_shared/cors.ts), ohne Netz.
// Aufruf:  deno test --allow-env supabase/tests/cors.test.ts
import { corsHeaders, erlaubteHerkuenfte, withCors } from "../functions/_shared/cors.ts";

const req = (origin: string | null, method = "POST") =>
  new Request("http://f/x", { method, headers: origin ? { Origin: origin } : {} });
const eq = (a: unknown, b: unknown, msg: string) => { if (a !== b) throw new Error(`${msg}: erwartet ${b}, ist ${a}`); };

Deno.test("eigene Adresse und lokale Tests sind erlaubt", () => {
  for (const o of ["https://vokabeltrainer.stefanberge.com", "http://localhost:8001", "http://127.0.0.1:8001"])
    eq(corsHeaders(req(o))["Access-Control-Allow-Origin"], o, o);
});
Deno.test("fremde Adressen, github.io und fehlender Origin bekommen kein Allow-Origin", () => {
  for (const o of ["https://evil.example", "https://bergestefan-commits.github.io", "http://localhost:8000", "https://vokabeltrainer.stefanberge.com.evil.example", null])
    eq(corsHeaders(req(o))["Access-Control-Allow-Origin"], undefined, String(o));
  eq(corsHeaders(req("https://evil.example"))["Vary"], "Origin", "Vary immer gesetzt");
});
Deno.test("Secret ALLOWED_ORIGINS ergänzt die Liste", () => {
  const l = erlaubteHerkuenfte("https://neu.example/, https://zwei.example");
  eq(l.includes("https://neu.example"), true, "mit Schrägstrich am Ende");
  eq(l.includes("https://zwei.example"), true, "zweiter Eintrag");
  eq(l.includes("https://vokabeltrainer.stefanberge.com"), true, "Standard bleibt");
  eq(corsHeaders(req("https://neu.example"), "https://neu.example")["Access-Control-Allow-Origin"], "https://neu.example", "Header");
});
Deno.test("withCors: OPTIONS ohne Handler, Antworten bekommen die Header", async () => {
  let aufrufe = 0;
  const h = withCors(() => { aufrufe++; return new Response("{}", { status: 401, headers: { "Content-Type": "application/json" } }); });
  const pre = await h(req("https://vokabeltrainer.stefanberge.com", "OPTIONS"));
  eq(pre.status, 200, "Preflight"); eq(aufrufe, 0, "Handler nicht aufgerufen");
  eq(pre.headers.get("Access-Control-Allow-Origin"), "https://vokabeltrainer.stefanberge.com", "Preflight-Origin");
  const ok = await h(req("https://vokabeltrainer.stefanberge.com"));
  eq(ok.status, 401, "Status bleibt"); eq(ok.headers.get("Content-Type"), "application/json", "eigene Header bleiben");
  eq(ok.headers.get("Access-Control-Allow-Origin"), "https://vokabeltrainer.stefanberge.com", "Origin gesetzt");
  const fremd = await h(req("https://evil.example"));
  eq(fremd.headers.get("Access-Control-Allow-Origin"), null, "fremd");
});
