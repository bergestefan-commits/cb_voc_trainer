// Vokabelheft – Datumshilfen (lokaler Kalender des Geräts).
// Keine Abhängigkeiten, kein DOM.

// Tage nach lokalem Kalender, damit "morgen" um Mitternacht beginnt und nicht 24 h später.
const dayNum = t => { const d = new Date(t); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); };
const todayKey = () => { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
const pad = n => String(n).padStart(2, "0");
const isoDay = (d = new Date()) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const weekStart = () => { const d = new Date(); d.setDate(d.getDate() - 6); return isoDay(d); };
// "YYYY-MM-DD" plus n Kalendertage (n darf negativ sein). Mittags gerechnet, damit Zeitumstellungen nicht stören.
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoDay(d); };
