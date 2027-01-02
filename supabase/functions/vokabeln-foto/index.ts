// Supabase Edge Function "vokabeln-foto"
// Liest Vokabeln aus einem Foto einer Schulbuch- oder Heftseite.
// Für den Betreiber, Konten mit Freigabe photo_import (F47) und Tarife, die den Foto-Import enthalten (Kontingent, F46a). Das Bild geht an die Claude-API von Anthropic, der
// API-Schlüssel liegt als Secret ANTHROPIC_API_KEY in Supabase.
// Gespeichert wird hier nichts: Die Funktion gibt nur die erkannten Wörter
// zurück, den Abgleich und Import macht admin.html.

import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";
import { withCors } from "../_shared/cors.ts";
import { reserveFeature } from "../_shared/tarif.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_B64 = 8_000_000; // ca. 6 MB Bild; admin.html verkleinert vorher

// Antwortformat, das Claude einhalten muss.
const SCHEMA = {
  type: "object",
  properties: {
    unit: { type: "string", description: "Unit/Lektion laut Seite, z. B. \"7\". Leer, wenn nicht erkennbar." },
    words: {
      type: "array",
      items: {
        type: "object",
        properties: {
          en: { type: "string", description: "Wort oder Ausdruck in der Fremdsprache" },
          de: { type: "string", description: "Deutsche Bedeutung" },
          sentences: {
            type: "array",
            description: "Genau drei verschiedene Beispielsätze zum Wort (bei Wendungen, die selbst schon ein Satz sind, eine leere Liste)",
            items: {
              type: "object",
              properties: {
                text: { type: "string", description: "Satz in der Fremdsprache" },
                text_de: { type: "string", description: "Der Satz auf Deutsch" },
              },
              required: ["text", "text_de"],
              additionalProperties: false,
            },
          },
          past: { type: "string", description: "Nur bei unregelmäßigen Verben: Simple Past, sonst leer" },
          participle: { type: "string", description: "Nur bei unregelmäßigen Verben: Past Participle, sonst leer" },
        },
        required: ["en", "de", "sentences", "past", "participle"],
        additionalProperties: false,
      },
    },
  },
  required: ["unit", "words"],
  additionalProperties: false,
};

const system = (lang: string, formen: string) => `Du liest Vokabeln aus Fotos von Schulbuch- oder Heftseiten für ein Vokabeltraining (Fremdsprache: ${lang}, Lernende sprechen Deutsch).

Regeln:
- Übernimm jedes Vokabelpaar der Seite genau einmal, in der Reihenfolge der Seite.
- "en" ist immer das Wort auf ${lang}, so geschrieben wie gedruckt (inklusive Artikel, z. B. "le chat" oder "to go"). Kurze Formen wie "sb./sth." darfst du so lassen.
- "de" ist die deutsche Bedeutung. Stehen mehrere Bedeutungen da, trenne sie mit ", ".
- Gibt es auf ${lang} mehrere gleichwertige Wörter (z. B. "grandad, grandfather"), trenne sie mit " / ".
- "sentences": Genau drei verschiedene, kurze, einfache Sätze (höchstens 12 Wörter, Wortschatz der Klassenstufe) in ${lang}, in denen das Wort genau so vorkommt, wie du es in "en" einträgst (bei Alternativen das erste). Steht auf der Seite ein Beispielsatz zum Wort, übernimm ihn als ersten der drei. Die Sätze sollen verschiedene Situationen zeigen, nicht nur andere Personen. Bei Wendungen, die selbst schon ein Satz sind, eine leere Liste.
- "text_de" zu jedem Satz: die natürliche deutsche Übersetzung (kein Wort-für-Wort, höchstens 200 Zeichen). Steht auf der Seite eine Übersetzung, übernimm sie.
${formen ? `- "past" und "participle": Ist "en" ein unregelmäßiges Verb (Grundform, z. B. "to go" oder "go"), trage ein: past = ${formen.split(" und ")[0]}, participle = ${formen.split(" und ")[1] ?? ""}. Bei Alternativen trenne mit " / ". Bei regelmäßigen Verben, anderen Wortarten, Wendungen und Sätzen beide leer lassen. Nur eintragen, wenn du sicher bist; nicht raten. Stehen die Formen auf der Seite, übernimm sie.` : `- "past" und "participle" bleiben immer leer.`}
- Lass Lautschrift, Seitenzahlen, Abkürzungen für Wortarten und Überschriften weg.
- Ergänze keine Wörter, die nicht auf dem Foto stehen. Ist etwas unleserlich, lass das Paar weg.
- "unit": Nummer oder Name der Unit/Lektion, falls auf der Seite erkennbar (nur die Nummer, z. B. "7"), sonst "".`;

// Modellwahl, Reihenfolge: Einstellung des Betreibers (betreiber.html, app_settings.model_foto) > Secret CLAUDE_MODEL_FOTO
// > Secret CLAUDE_MODEL > Standard. Der API-Schlüssel ANTHROPIC_API_KEY bleibt für alle Modelle derselbe.
// deno-lint-ignore no-explicit-any
async function modelFor(sb: any): Promise<string> {
  try {
    const { data } = await sb.from("app_settings").select("model_foto").eq("id", true).maybeSingle();
    const v = data?.model_foto;
    if (typeof v === "string" && /^claude-[a-z0-9.-]{1,60}$/.test(v.trim())) return v.trim();
  } catch (_e) { /* Spalte fehlt (Migration nicht gelaufen) oder nicht lesbar: Secret/Standard */ }
  return (Deno.env.get("CLAUDE_MODEL_FOTO") ?? "").trim() || (Deno.env.get("CLAUDE_MODEL") ?? "").trim() || "claude-sonnet-5-6";
}
// Haiku kennt den Parameter "effort" nicht; für alle anderen Modelle wird er mitgeschickt.
const outputConfig = (model: string, format: unknown) => /haiku/i.test(model) ? { format } : { effort: "medium", format };
const anthropic = new Anthropic(); // liest ANTHROPIC_API_KEY aus der Umgebung

Deno.serve(withCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Nur POST." }, 405);

  // Die (kostenpflichtige) Auswertung prüft use_feature (Tarif, Freigabe, Kontingent) weiter unten.
  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
  );
  // Notbremse des Betreibers (app_settings.photo_enabled); fehlt die Spalte (Migration nicht gelaufen), ist die Funktion an.
  try {
    const { data: st } = await sb.from("app_settings").select("photo_enabled").eq("id", true).maybeSingle();
    if (st && st.photo_enabled === false) return json({ error: "Die Foto-Funktion ist gerade abgeschaltet." }, 503);
  } catch (_e) { /* ignorieren */ }

  let body: { image?: unknown; media_type?: unknown; lang_name?: unknown; formen?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage." }, 400); }
  const image = typeof body.image === "string" ? body.image : "";
  const mediaType = typeof body.media_type === "string" && TYPES.includes(body.media_type) ? body.media_type : "image/jpeg";
  // Bedeutung von past/participle je Sprache (Browser: VERB_FORMS_INFO in rules.js), z. B. "Simple Past und Past Participle"; ohne Angabe keine Formen
  const formen = typeof body.formen === "string" ? body.formen.trim().slice(0, 80) : "";
  const lang = typeof body.lang_name === "string" && body.lang_name.trim() ? body.lang_name.trim().slice(0, 40) : "Englisch";
  if (!image) return json({ error: "Kein Bild erhalten." }, 400);
  if (image.length > MAX_B64) return json({ error: "Das Bild ist zu groß." }, 413);

  const model = await modelFor(sb);
  // Erst jetzt zählen (Eingaben sind geprüft); ohne Erfolg gibt es den Versuch zurück.
  const use = await reserveFeature(sb, "photo_import", model);
  if (!use.ok) return json(use.body, use.status);
  let done = false;
  try {
    const msg = await anthropic.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: outputConfig(model, { type: "json_schema", schema: SCHEMA }),
      system: system(lang, formen),
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
          { type: "text", text: `Lies alle Vokabelpaare (${lang} – Deutsch) aus diesem Foto.` },
        ],
      }],
    } as any);
    await use.record(msg);   // F49a: Kosten messen, auch wenn die Antwort unbrauchbar ist

    if (msg.stop_reason === "refusal") return json({ error: "Claude hat das Bild nicht ausgewertet." }, 422);
    if (msg.stop_reason === "max_tokens") return json({ error: "Zu viele Wörter auf einmal. Fotografiere weniger pro Bild." }, 422);
    const text = msg.content.find((b: { type: string }) => b.type === "text") as { text: string } | undefined;
    if (!text) return json({ error: "Keine Antwort von Claude." }, 502);
    const out = JSON.parse(text.text);
    const words = (Array.isArray(out.words) ? out.words : [])
      .map((w: { en?: unknown; de?: unknown; sentences?: unknown; past?: unknown; participle?: unknown }) => {
        // F173: bis zu drei Sätze, ohne Doppelte; example/example_de = erster Satz (Rückfall für ältere Oberflächen)
        const seen = new Set<string>();
        const sentences: { text: string; text_de: string }[] = [];
        for (const x of Array.isArray(w.sentences) ? w.sentences as { text?: unknown; text_de?: unknown }[] : []) {
          const text = String(x?.text ?? "").trim().slice(0, 200), k = text.toLowerCase();
          if (!text || seen.has(k) || sentences.length >= 3) continue;
          seen.add(k); sentences.push({ text, text_de: String(x?.text_de ?? "").trim().slice(0, 200) });
        }
        return {
        en: String(w.en ?? "").trim(), de: String(w.de ?? "").trim(), sentences,
        example: sentences[0]?.text ?? "", example_de: sentences[0]?.text_de ?? "",
        // Formen nur, wenn beide da sind (die Spalten verlangen beides oder nichts)
        ...(formen && String(w.past ?? "").trim() && String(w.participle ?? "").trim() ? { past: String(w.past).trim().slice(0, 60), participle: String(w.participle).trim().slice(0, 60) } : { past: "", participle: "" }),
        };
      })
      .filter((w: { en: string; de: string }) => w.en && w.de);
    done = true;
    return json({ unit: String(out.unit ?? "").trim(), words });
  } catch (e) {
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
  } finally {
    if (!done) await use.refund();
  }
}));
