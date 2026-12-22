// Gemeinsame Regeln für inaktive Konten (F44b). Rein, ohne Datenbank und ohne Uhr, damit sie sich testen lassen.
// Ein Konto ist inaktiv, wenn seit INACTIVE_MONTHS Monaten niemand (Eltern oder Kinder) angemeldet war oder geübt hat.
// Dann bekommen die Eltern eine Erinnerungs-E-Mail (inactive_notice_at wird gesetzt). Passiert in GRACE_DAYS Tagen nichts,
// wird das Konto gelöscht. Jede Aktivität nach der Mail setzt die Sache zurück.

export const INACTIVE_MONTHS = 24;
export const GRACE_DAYS = 30;

export type KontoZeile = { account_id: string; last_activity: string | null; notice_at: string | null };
export type Aktion = "nichts" | "mahnen" | "warten" | "zuruecksetzen" | "loeschen";

const addMonths = (d: Date, m: number) => { const r = new Date(d.getTime()); r.setUTCMonth(r.getUTCMonth() + m); return r; };
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);

export function entscheide(z: KontoZeile, jetzt: Date): Aktion {
  const letzte = z.last_activity ? new Date(z.last_activity) : null;
  if (!letzte || isNaN(letzte.getTime())) return "nichts";   // ohne bekannte Aktivität nie anfassen
  if (!z.notice_at) return letzte < addMonths(jetzt, -INACTIVE_MONTHS) ? "mahnen" : "nichts";
  const notiz = new Date(z.notice_at);
  if (letzte > notiz) return "zuruecksetzen";
  if (letzte >= addMonths(jetzt, -INACTIVE_MONTHS)) return "zuruecksetzen";
  return jetzt >= addDays(notiz, GRACE_DAYS) ? "loeschen" : "warten";
}

// Tag der Löschung für den Mailtext
export const loeschtag = (notiz: Date) => addDays(notiz, GRACE_DAYS);
