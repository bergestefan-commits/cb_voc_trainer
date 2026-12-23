// F46a: Darf dieses Konto die KI-Funktion noch nutzen? Gemeinsam für vokabeln-foto und vokabeln-saetze.
// use_feature (migration-tarife.sql) prüft Freigabe und Tarif und zählt in einem Schritt. Schlägt der Claude-Aufruf fehl,
// gibt refund() den Zähler zurück (nur mit Service-Schlüssel möglich).
import { createClient } from "npm:@supabase/supabase-js@2";

export type Reservation =
  | { ok: true; refund: () => Promise<void>; record: (msg: unknown) => Promise<void> }
  | { ok: false; status: number; body: { error: string; code: string } };

// deno-lint-ignore no-explicit-any
export async function reserveFeature(sb: any, feature: string, model: string): Promise<Reservation> {
  const { data, error } = await sb.rpc("use_feature", { p_feature: feature, p_model: model });
  if (error) console.error("use_feature fehlgeschlagen (migration-tarife.sql nicht ausgeführt?)", error.message);
  // F46b: gemeinsames Tagesbudget aller Gratis-Konten (Trigger ai_usage_free_budget)
  if (error?.code === "VH002") return { ok: false, status: 429, body: { error: "Für heute sind alle Gratis-Versuche vergeben. Versuch es morgen wieder.", code: "budget" } };
  if (error || !data?.ok) {
    if (data?.reason === "quota") {
      const when = data.period === "total" ? "Alle " + data.limit + " Versuche deines Tarifs sind aufgebraucht."
        : data.period === "year" ? "Du hast in den letzten 12 Monaten alle " + data.limit + " Versuche genutzt. Sobald ältere Versuche ein Jahr zurückliegen, werden wieder welche frei."
        : "Für diesen Monat sind alle " + data.limit + " Versuche aufgebraucht. Ab dem 1. geht es weiter.";
      return { ok: false, status: 429, body: { error: when, code: "quota" } };
    }
    return { ok: false, status: 403, body: { error: "Diese Funktion ist in deinem Tarif nicht enthalten.", code: "plan" } };
  }
  const refund = async () => {
    try {
      const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
      await admin.rpc("refund_ai_usage", { p_id: data.usage_id });
    } catch (_e) { /* dann zählt der Versuch */ }
  };
  // F49a: Tokenzahlen der Claude-Antwort für die Kostenmessung eintragen (nur Zahlen und der tatsächlich benutzte Modellname, keine Inhalte).
  // Vor dem Prüfen der Antwort aufrufen: Auch eine abgelehnte oder abgeschnittene Antwort hat Geld gekostet. Fehler hier dürfen nie den Aufruf scheitern lassen.
  const record = async (msg: unknown) => {
    const t = tokensOf(msg);
    if (!t) return;
    try {
      const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
      await admin.rpc("record_ai_tokens", { p_id: data.usage_id, p_in: t.input, p_out: t.output, p_model: t.model });
    } catch (_e) { /* nur die Messung fehlt */ }
  };
  return { ok: true, refund, record };
}

// Tokens aus der Antwort von Claude (usage). Zwischenspeicher-Tokens zählen zur Eingabe. Ohne usage: null.
export function tokensOf(msg: unknown): { input: number; output: number; model: string | null } | null {
  const m = msg as { usage?: Record<string, unknown>; model?: unknown } | null;
  const u = m?.usage;
  if (!u) return null;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
  const input = n(u.input_tokens) + n(u.cache_creation_input_tokens) + n(u.cache_read_input_tokens);
  const output = n(u.output_tokens);
  const model = typeof m?.model === "string" && /^[a-z0-9.-]{1,80}$/.test(m.model) ? m.model : null;
  return { input, output, model };
}
