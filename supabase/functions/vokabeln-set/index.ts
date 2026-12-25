// Supabase Edge Function "vokabeln-set" (F70, Set-Werkstatt)
// Drei Aufträge für den Betreiber (is_admin liefert is_operator), alle ohne Speichern:
//   "entwurf":  Brief -> Set mit Units und Wörtern (Fremdwort, Deutsch, Hinweis, Beispielsatz)
//   "aendern":  Brief + aktueller Entwurf + Anweisung -> neuer Entwurf (Chat in betreiber.html)
//   "pruefen":  Brief + Entwurf -> Befunde zu einzelnen Wörtern (Gegenprüfung)
// Die Wörter gehen an die Claude-API von Anthropic, der Schlüssel liegt als Secret ANTHROPIC_API_KEY in Supabase.
// Der Entwurf lebt im Browser; gespeichert wird erst von betreiber.html nach der Prüfung durch den Betreiber.

import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";
import { withCors } from "../_shared/cors.ts";
import { reserveFeature } from "../_shared/tarif.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Dieselben Grenzen wie WS_* in js/shared/rules.js
const MAX_WORDS = 60, MAX_UNITS = 8, EXAMPLE_MAX = 200, TEXT_MAX = 100;
const LANGS = ["Englisch", "Spanisch", "Französisch", "Italienisch"];
const LEVELS = ["A1", "A2", "B1", "B2"];
// Themen für den Lernpfad (F107/F108), dieselben Ids und Namen wie PATH_TOPICS in js/shared/rules.js (ein Test vergleicht beides)
const TOPICS: Record<string, string> = {
  begruessung: "Begrüßen und Höflichkeit", vorstellen: "Sich vorstellen", zahlen: "Zahlen und Geld", zeit: "Zeit und Datum", essen: "Essen und Trinken",
  restaurant: "Restaurant und Café", einkaufen: "Einkaufen", unterwegs: "Unterwegs und Verkehr", orientierung: "Orientierung und Wegbeschreibung",
  hotel: "Hotel und Unterkunft", notfall: "Notfall und Gesundheit", wetter: "Wetter", familie: "Familie und Freunde", wohnen: "Wohnen und Haushalt",
  freizeit: "Freizeit und Hobbys", arbeit: "Arbeit und Beruf", schule: "Schule und Lernen", technik: "Technik und Medien", natur: "Tiere und Natur",
  kleidung: "Kleidung", koerper: "Körper", gefuehle: "Gefühle und Meinung",
};
const TOPIC_IDS = Object.keys(TOPICS), TOPICS_PER_UNIT = 4;

const DRAFT_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", description: "Name des Sets, kurz, auf Deutsch" },
    units: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "Name der Unit (Teilthema), kurz, auf Deutsch" },
          topics: { type: "array", items: { type: "string", enum: TOPIC_IDS }, description: "Ein bis zwei Themen der Unit aus der Liste, sonst leer" },
          words: {
            type: "array",
            items: {
              type: "object",
              properties: {
                en: { type: "string", description: "Wort in der Fremdsprache" },
                de: { type: "string", description: "Deutsche Bedeutung" },
                hint: { type: "string", description: "Kurzer Hinweis nur bei Mehrdeutigkeit, sonst leer" },
                example: { type: "string", description: "Beispielsatz in der Fremdsprache" },
                example_de: { type: "string", description: "Der Beispielsatz auf Deutsch" },
              },
              required: ["en", "de", "hint", "example", "example_de"],
              additionalProperties: false,
            },
          },
        },
        required: ["name", "topics", "words"],
        additionalProperties: false,
      },
    },
  },
  required: ["name", "units"],
  additionalProperties: false,
};
const CHECK_SCHEMA = {
  type: "object",
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          unit: { type: "string" }, en: { type: "string" },
          problem: { type: "string", description: "Was ist falsch oder fragwürdig, ein Satz auf Deutsch" },
          suggestion: { type: "string", description: "Verbesserungsvorschlag, sonst leer" },
        },
        required: ["unit", "en", "problem", "suggestion"],
        additionalProperties: false,
      },
    },
  },
  required: ["findings"],
  additionalProperties: false,
};

type Brief = { topic: string; lang_name: string; level: string; audience: string; words: number; units: number; notes: string; gap_topics: string[]; avoid_words: string[]; avoid_units: string[] };
type Draft = { name: string; units: { name: string; topics: string[]; words: { en: string; de: string; hint: string; example: string; example_de: string }[] }[] };

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const list = (v: unknown, max: number): string[] => [...new Set(Array.isArray(v) ? v.filter((x: unknown) => typeof x === "string").map((x: string) => str(x, TEXT_MAX)).filter(Boolean) : [])].slice(0, max) as string[];

function cleanBrief(b: any): Brief | null {
  if (!b || typeof b !== "object") return null;
  const lang_name = LANGS.includes(b.lang_name) ? b.lang_name : "";
  const topic = str(b.topic, 60);
  if (!lang_name || !topic) return null;
  return {
    topic, lang_name, level: LEVELS.includes(b.level) ? b.level : "A1", audience: b.audience === "erwachsene" ? "erwachsene" : "kinder",
    words: Math.max(10, Math.min(MAX_WORDS, parseInt(b.words, 10) || 50)), units: Math.max(1, Math.min(MAX_UNITS, parseInt(b.units, 10) || 4)),
    notes: str(b.notes, 400),
    // F108: Themen, die ein Lernpfad noch braucht (nur bekannte Ids); mit ihnen ist der Auftrag ein "Lücken füllen"-Entwurf
    gap_topics: [...new Set(Array.isArray(b.gap_topics) ? b.gap_topics.filter((t: unknown) => typeof t === "string" && TOPIC_IDS.includes(t)) : [])].slice(0, MAX_UNITS) as string[],
    // F109: Teil eines größeren Sets: was schon im Set steht (Wörter, Unit-Namen), damit nichts doppelt vorkommt
    avoid_words: list(b.avoid_words, 200), avoid_units: list(b.avoid_units, MAX_UNITS),
  };
}
function cleanDraft(d: any): Draft | null {
  if (!d || !Array.isArray(d.units)) return null;
  const units = d.units.slice(0, MAX_UNITS).map((u: any) => ({
    name: str(u?.name, TEXT_MAX),
    topics: [...new Set(Array.isArray(u?.topics) ? u.topics.filter((t: unknown) => typeof t === "string" && TOPIC_IDS.includes(t)) : [])].slice(0, TOPICS_PER_UNIT) as string[],
    words: (Array.isArray(u?.words) ? u.words : []).map((w: any) => ({
      en: str(w?.en, TEXT_MAX), de: str(w?.de, TEXT_MAX), hint: str(w?.hint, EXAMPLE_MAX), example: str(w?.example, EXAMPLE_MAX), example_de: str(w?.example_de, EXAMPLE_MAX),
    })).filter((w: { en: string; de: string }) => w.en && w.de),
  })).filter((u: { name: string; words: unknown[] }) => u.name && u.words.length);
  const n = units.reduce((s: number, u: { words: unknown[] }) => s + u.words.length, 0);
  if (!units.length || n > MAX_WORDS) return null;
  return { name: str(d.name, 80), units };
}

const system = (b: Brief) => `Du erstellst Vokabelsets für ein Vokabeltraining. Lernende sprechen Deutsch und lernen ${b.lang_name}.
Zielgruppe: ${b.audience === "kinder" ? "Kinder (Wortschatz und Beispielsätze kindgerecht, ohne echte Personen, ohne Gewalt, Alkohol oder anderes Unpassendes)" : "Erwachsene (Alltag, Reisen, Beruf; sachlich)"}.
Niveau: ${b.level} nach dem Europäischen Referenzrahmen. Nur Wörter, die zu diesem Niveau und zum Thema passen.

Regeln:
- "en" ist immer das Wort in ${b.lang_name} (so heißt das Feld historisch), "de" die deutsche Bedeutung.
- Nomen in Sprachen mit Artikel mit bestimmtem Artikel (zum Beispiel "el gato", "la casa", "le chat", "l'eau", "il cane"), Englisch ohne Artikel. Verben im Infinitiv.
- Echte Alternativen in "en" und "de" trennst du mit " / " (zum Beispiel "hello / hi"). Nur, wenn beides gleich gut passt.
- "hint" bleibt leer, außer das deutsche Wort ist mehrdeutig (zum Beispiel "(Tier)" oder "(Gebäude)").
- "example": ein kurzer, einfacher Satz in ${b.lang_name}, höchstens 12 Wörter, der das Wort enthält (bei Nomen mit Artikel reicht das Nomen). Ist "en" selbst schon ein ganzer Satz, bleibt "example" leer.
- "example_de": die natürliche deutsche Übersetzung des Satzes aus "example" (kein Wort-für-Wort, höchstens 200 Zeichen). Ist "example" leer, bleibt "example_de" leer.
- Jedes Wort kommt im Set nur einmal vor. Keine Wörter aus Schulbuch-Wortlisten abschreiben, formuliere frei.
- Units sind Teilthemen mit je 5 bis 20 Wörtern, der Name ist kurz und deutsch.
- Der Name des Sets ist kurz und deutsch und enthält nicht die Sprache.
- "topics" einer Unit: ein bis zwei Ids aus dieser Liste, die zum Teilthema passen (sonst leer): ${TOPIC_IDS.map((id) => id + " = " + TOPICS[id]).join("; ")}.${b.gap_topics.length ? `
- Dieser Entwurf füllt Lücken in einem Lernpfad. Diese Themen fehlen: ${b.gap_topics.map((id) => id + " = " + TOPICS[id]).join("; ")}. Jede Unit deckt genau eines dieser Themen ab (Name der Unit passend dazu) und trägt dessen Id in "topics" ein. Nimm keine Wörter aus anderen Themen.` : ""}${b.avoid_words.length || b.avoid_units.length ? `
- Dies ist ein weiterer Teil eines Sets, das schon Wörter enthält. Diese Wörter (Feld "en") stehen schon im Set und kommen nicht noch einmal vor, auch nicht in anderer Schreibweise: ${b.avoid_words.join("; ") || "(keine)"}. Diese Unit-Namen sind vergeben, nimm andere: ${b.avoid_units.join("; ") || "(keine)"}.` : ""}`;


// F110: Units eines bestehenden Sets einordnen (Niveau und Themen je Unit aus ihren Wörtern), nur Vorschläge für den Betreiber
const TAG_MAX_UNITS = 12, TAG_MAX_WORDS = 15;
const TAG_SCHEMA = {
  type: "object",
  properties: {
    units: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string", description: "Der Schlüssel der Unit aus der Eingabe, unverändert" },
          level: { type: "string", enum: LEVELS, description: "Niveau nach GER, das zum Wortschatz der Unit passt" },
          topics: { type: "array", items: { type: "string", enum: TOPIC_IDS }, description: "Ein bis vier Themen aus der Liste, die zum Inhalt passen, sonst leer" },
        },
        required: ["key", "level", "topics"],
        additionalProperties: false,
      },
    },
  },
  required: ["units"],
  additionalProperties: false,
};
type TagInput = { lang_name: string; deck_name: string; deck_level: string; units: { key: string; name: string; words: { en: string; de: string }[] }[] };
function cleanTagInput(b: any): TagInput | null {
  const t = b?.tags;
  if (!t || typeof t !== "object" || !Array.isArray(t.units)) return null;
  const seen = new Set<string>();
  const units = t.units.slice(0, TAG_MAX_UNITS).map((u: any) => ({
    key: str(u?.key, TEXT_MAX), name: str(u?.name, TEXT_MAX),
    words: (Array.isArray(u?.words) ? u.words : []).slice(0, TAG_MAX_WORDS).map((w: any) => ({ en: str(w?.en, TEXT_MAX), de: str(w?.de, TEXT_MAX) })).filter((w: { en: string; de: string }) => w.en && w.de),
  })).filter((u: { key: string; words: unknown[] }) => u.key && u.words.length && !seen.has(u.key) && seen.add(u.key));
  if (!units.length) return null;
  return { lang_name: str(t.lang_name, 30) || "Fremdsprache", deck_name: str(t.deck_name, 80), deck_level: LEVELS.includes(t.deck_level) ? t.deck_level : "", units };
}
const tagSystem = (t: TagInput) => `Du ordnest Units eines Vokabelsets ein. Die Lernenden sprechen Deutsch und lernen ${t.lang_name}.${t.deck_name ? ` Das Set heißt "${t.deck_name}".` : ""}${t.deck_level ? ` Es ist insgesamt für das Niveau ${t.deck_level} gedacht (nur ein Hinweis, einzelne Units können abweichen).` : ""}
Für jede Unit gibst du genau einen Eintrag mit dem "key" aus der Eingabe zurück:
- "level": das Niveau nach dem Europäischen Referenzrahmen (A1, A2, B1, B2), das zum Wortschatz der Unit passt. Maßgeblich sind die Wörter, nicht der Name.
- "topics": ein bis vier Ids aus dieser Liste, die den Inhalt der Unit wirklich beschreiben (sonst leer): ${TOPIC_IDS.map((id) => id + " = " + TOPICS[id]).join("; ")}.
Rate nicht: passt kein Thema, bleibt die Liste leer. "en" ist das Wort in ${t.lang_name}, "de" die deutsche Bedeutung.`;

const briefText = (b: Brief) => `Thema: ${b.topic}
Gewünscht: etwa ${b.words} Wörter in ${b.units} Units.${b.notes ? "\nHinweise des Betreibers: " + b.notes : ""}`;

// Modellwahl, Reihenfolge: Einstellung des Betreibers (betreiber.html, app_settings.model_set) > Secret CLAUDE_MODEL_SET
// > Secret CLAUDE_MODEL > Standard. Der API-Schlüssel ANTHROPIC_API_KEY bleibt für alle Modelle derselbe.
// deno-lint-ignore no-explicit-any
async function modelFor(sb: any): Promise<string> {
  try {
    const { data } = await sb.from("app_settings").select("model_set").eq("id", true).maybeSingle();
    const v = data?.model_set;
    if (typeof v === "string" && /^claude-[a-z0-9.-]{1,60}$/.test(v.trim())) return v.trim();
  } catch (_e) { /* Spalte fehlt (Migration nicht gelaufen) oder nicht lesbar: Secret/Standard */ }
  return (Deno.env.get("CLAUDE_MODEL_SET") ?? "").trim() || (Deno.env.get("CLAUDE_MODEL") ?? "").trim() || "claude-sonnet-5-6";
}
// Haiku kennt den Parameter "effort" nicht; für alle anderen Modelle wird er mitgeschickt.
const outputConfig = (model: string, format: unknown) => /haiku/i.test(model) ? { format } : { effort: "medium", format };
const anthropic = new Anthropic(); // liest ANTHROPIC_API_KEY aus der Umgebung

async function ask(model: string, sys: string, user: string, schema: unknown, use: { record: (m: unknown) => Promise<void> }) {
  const msg = await anthropic.beta.messages.create({
    model,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: outputConfig(model, { type: "json_schema", schema }),
    system: sys,
    messages: [{ role: "user", content: user }],
  } as any);
  await use.record(msg);   // F108: Kosten messen, auch wenn die Antwort unbrauchbar ist
  if (msg.stop_reason === "refusal") throw new Fail("Claude hat diesen Auftrag nicht ausgeführt.", 422);
  if (msg.stop_reason === "max_tokens") throw new Fail("Die Antwort wurde zu lang. Bitte weniger Wörter anfordern.", 422);
  const text = msg.content.find((b: { type: string }) => b.type === "text") as { text: string } | undefined;
  if (!text) throw new Fail("Keine Antwort von Claude.", 502);
  try { return JSON.parse(text.text); } catch { throw new Fail("Die Antwort von Claude war nicht lesbar.", 502); }
}
class Fail extends Error { constructor(m: string, public status: number) { super(m); } }

// Fehlermeldung für den Betreiber (gemeinsam für Entwürfe und das Einordnen von Units)
function errorResponse(e: unknown): Response {
  if (e instanceof Fail) return json({ error: e.message }, e.status);
  console.error(e);
  if (e instanceof Anthropic.APIError) {
    const err = e as { status?: number; message: string };
    const status = err.status ?? 502;
    const hint = status === 401 ? "Der Claude-API-Schlüssel fehlt, ist falsch oder abgelaufen. Leg in der Anthropic Console einen neuen an und trag ihn in Supabase unter Edge Functions → Secrets als ANTHROPIC_API_KEY ein."
      : status === 402 || /credit|billing/i.test(err.message) ? "Das Guthaben bei Anthropic ist aufgebraucht. Lade in der Anthropic Console unter Billing nach."
      : status === 429 ? "Gerade zu viele Anfragen. Versuch es gleich nochmal."
      : status === 529 || status >= 500 ? "Claude ist gerade überlastet. Versuch es gleich nochmal."
      : "Claude-Fehler: " + err.message;
    return json({ error: hint }, 502);
  }
  return json({ error: "Auswertung fehlgeschlagen." }, 500);
}

Deno.serve(withCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Nur POST." }, 405);

  // Nur der Betreiber darf die (kostenpflichtige) Auswertung auslösen.
  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
  );
  const { data: isAdmin, error: authError } = await sb.rpc("is_admin");
  if (authError || isAdmin !== true) return json({ error: "Nur für den Betreiber." }, 403);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage." }, 400); }
  if (body?.mode === "themen") {
    const tags = cleanTagInput(body);
    if (!tags) return json({ error: "Keine Units mit Wörtern." }, 400);
    const model = await modelFor(sb);
    const use = await reserveFeature(sb, "unit_tags", model);
    if (!use.ok) return json(use.body, use.status);
    let done = false;
    try {
      const out = await ask(model, tagSystem(tags), "Units (JSON):\n" + JSON.stringify(tags.units), TAG_SCHEMA, use);
      const keys = new Set(tags.units.map((u) => u.key));
      const seen = new Set<string>();
      const units = (Array.isArray(out.units) ? out.units : []).filter((u: any) => typeof u?.key === "string" && keys.has(u.key) && !seen.has(u.key) && seen.add(u.key)).map((u: any) => ({
        key: u.key, level: LEVELS.includes(u.level) ? u.level : "",
        topics: [...new Set(Array.isArray(u.topics) ? u.topics.filter((x: unknown) => typeof x === "string" && TOPIC_IDS.includes(x)) : [])].slice(0, TOPICS_PER_UNIT) as string[],
      }));
      done = true;
      return json({ units });
    } catch (e) {
      return errorResponse(e);
    } finally {
      if (!done) await use.refund();
    }
  }
  const brief = cleanBrief(body?.brief);
  if (!brief) return json({ error: "Thema und Sprache fehlen." }, 400);
  const mode = body?.mode;
  if (mode !== "entwurf" && mode !== "aendern" && mode !== "pruefen") return json({ error: "Unbekannter Auftrag." }, 400);
  const cur = mode === "entwurf" ? null : cleanDraft(body?.draft), instruction = str(body?.instruction, 1000);
  if (mode === "aendern" && (!cur || !instruction)) return json({ error: "Entwurf oder Anweisung fehlt." }, 400);
  if (mode === "pruefen" && !cur) return json({ error: "Kein Entwurf." }, 400);
  const model = await modelFor(sb);
  // F108: Erst jetzt, wenn die Eingaben stimmen, wird der Aufruf protokolliert (Tabelle ai_usage, Tokens für die Kostenübersicht).
  // "Lücken füllen" (Themen aus einem Pfad-Vorschlag im Brief) läuft unter eigenem Namen, damit die Kosten getrennt sichtbar sind.
  const use = await reserveFeature(sb, brief.gap_topics.length ? "path_gaps" : "set_workshop", model);
  if (!use.ok) return json(use.body, use.status);
  let done = false;

  try {
    if (mode === "entwurf") {
      const out = cleanDraft(await ask(model, system(brief), briefText(brief), DRAFT_SCHEMA, use));
      if (!out) throw new Fail("Der Entwurf war leer oder zu groß. Versuch es nochmal.", 502);
      done = true;
      return json({ draft: out });
    }
    if (mode === "aendern") {
      const out = cleanDraft(await ask(model, system(brief),
        briefText(brief) + "\n\nAktueller Entwurf (JSON):\n" + JSON.stringify(cur) +
        "\n\nAnweisung des Betreibers: " + instruction +
        "\n\nGib den vollständigen neuen Entwurf zurück. Was die Anweisung nicht betrifft, bleibt unverändert.", DRAFT_SCHEMA, use));
      if (!out) throw new Fail("Der neue Entwurf war leer oder zu groß. Versuch es nochmal.", 502);
      done = true;
      return json({ draft: out });
    }
    {
      const sys = `Du prüfst ein Vokabelset (${brief.lang_name}, Niveau ${brief.level}, Zielgruppe ${brief.audience === "kinder" ? "Kinder" : "Erwachsene"}, Muttersprache der Lernenden: Deutsch) kritisch, bevor es veröffentlicht wird.
Melde nur echte Probleme, jeweils zu einem Wort ("en" so wie im Entwurf, "unit" wie im Entwurf):
- falsche oder ungenaue Übersetzung
- Rechtschreib- oder Grammatikfehler (auch im Beispielsatz, falscher Artikel)
- mehrdeutiges deutsches Wort ohne Hinweis
- Wort über oder unter dem Niveau
- für Kinder unpassender Inhalt (nur bei Zielgruppe Kinder)
- Beispielsatz unnatürlich oder passt nicht zum Wort
Ist alles in Ordnung, gib eine leere Liste zurück. Keine Stilfragen, keine Lob-Einträge.`;
      const out = await ask(model, sys, "Entwurf (JSON):\n" + JSON.stringify(cur), CHECK_SCHEMA, use);
      const findings = (Array.isArray(out.findings) ? out.findings : []).slice(0, 100).map((f: any) => ({
        unit: str(f?.unit, TEXT_MAX), en: str(f?.en, TEXT_MAX), problem: str(f?.problem, 300), suggestion: str(f?.suggestion, 300),
      })).filter((f: { problem: string }) => f.problem);
      done = true;
      return json({ findings });
    }
  } catch (e) {
    return errorResponse(e);
  } finally {
    if (!done) await use.refund();
  }
}));
