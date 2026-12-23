// F13: CORS nur für die eigenen Adressen statt "*".
// Wichtig: CORS schützt nur vor fremden Webseiten im Browser. Den eigentlichen Schutz bilden Anmeldung, Rollenprüfung, Kontingente
// und die Notbremse in den Functions selbst. Skripte (curl) ignorieren CORS.
// Erlaubt: die Adresse der Seite (Datei CNAME; github.io leitet nur weiter und sendet nie selbst) und Stefans lokale Tests.
// Weitere Adressen: Secret ALLOWED_ORIGINS, kommagetrennt (z. B. "https://neue-domain.de").

export const STANDARD_HERKUENFTE = [
  "https://vokabeltrainer.stefanberge.com",
  "http://localhost:8001",
  "http://127.0.0.1:8001",
];

export function erlaubteHerkuenfte(extra: string | undefined = Deno.env.get("ALLOWED_ORIGINS")): string[] {
  const mehr = (extra ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  return [...STANDARD_HERKUENFTE, ...mehr];
}

/** Antwort-Header für CORS. Ohne erlaubten Origin gibt es kein Access-Control-Allow-Origin (der Browser blockiert dann). */
export function corsHeaders(req: Request, extra?: string): Record<string, string> {
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  const origin = req.headers.get("Origin");
  if (origin && erlaubteHerkuenfte(extra).includes(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

/** Umhüllt einen Handler: beantwortet OPTIONS und setzt die CORS-Header auf jede Antwort. */
export function withCors(handler: (req: Request) => Promise<Response> | Response) {
  return async (req: Request): Promise<Response> => {
    const h = corsHeaders(req);
    if (req.method === "OPTIONS") return new Response("ok", { headers: h });
    const res = await handler(req);
    for (const [k, v] of Object.entries(h)) res.headers.set(k, v);
    return res;
  };
}
