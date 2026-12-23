// F49b: kleiner Stripe-Client ohne Bibliothek (nur fetch) und die Prüfung der Webhook-Signatur.
// Der geheime Schlüssel (STRIPE_SECRET_KEY) liegt nur als Secret in Supabase, nie im Repo und nie im Browser.

export type FetchFn = typeof fetch;

/** Stripe erwartet Formulardaten mit verschachtelten Namen: a[b][0][c]=1 */
export function encodeForm(obj: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => {
      if (x !== null && typeof x === "object") out.push(...encodeForm(x as Record<string, unknown>, `${key}[${i}]`));
      else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(x))}`);
    });
    else if (typeof v === "object") out.push(...encodeForm(v as Record<string, unknown>, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

/** Schlüssel prüfen: Live-Schlüssel nur mit ausdrücklicher Freigabe (STRIPE_ALLOW_LIVE=1), solange nur getestet wird. */
export function keyProblem(key: string | undefined, allowLive = Deno.env.get("STRIPE_ALLOW_LIVE")): string | null {
  if (!key) return "Bezahlen ist noch nicht eingerichtet.";
  if (!/^(sk|rk)_(test|live)_/.test(key)) return "Der Stripe-Schlüssel sieht nicht richtig aus.";
  if (/^(sk|rk)_live_/.test(key) && allowLive !== "1") return "Echtes Geld ist noch nicht freigeschaltet (nur Testmodus).";
  return null;
}

export class StripeError extends Error {
  constructor(public status: number, public stripeMessage: string) { super(stripeMessage); }
}

export async function stripePost(key: string, path: string, params: Record<string, unknown>, fetchFn: FetchFn = fetch): Promise<any> {
  const res = await fetchFn(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: encodeForm(params).join("&"),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new StripeError(res.status, String(data?.error?.message ?? `Stripe ${res.status}`));
  return data;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Prüft den Header "Stripe-Signature: t=…,v1=…" gegen den Rohtext der Anfrage. toleranceSec schützt vor Wiederholungen. */
export async function verifySignature(payload: string, header: string | null, secret: string, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find((p) => p[0] === "t")?.[1];
  const sigs = parts.filter((p) => p[0] === "v1").map((p) => p[1] ?? "");
  if (!t || !/^\d+$/.test(t) || sigs.length === 0) return false;
  if (Math.abs(nowSec - Number(t)) > toleranceSec) return false;
  const expected = await hmacHex(secret, `${t}.${payload}`);
  return sigs.some((s) => sameText(s, expected));
}
