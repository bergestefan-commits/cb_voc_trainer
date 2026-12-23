// F46a: Darf dieses Konto die KI-Funktion noch nutzen? Gemeinsam für vokabeln-foto und vokabeln-saetze.
// use_feature (migration-tarife.sql) prüft Freigabe und Tarif und zählt in einem Schritt. Schlägt der Claude-Aufruf fehl,
// gibt refund() den Zähler zurück (nur mit Service-Schlüssel möglich).
import { createClient } from "npm:@supabase/supabase-js@2";

export type Reservation =
  | { ok: true; refund: () => Promise<void> }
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
  return { ok: true, refund };
}
