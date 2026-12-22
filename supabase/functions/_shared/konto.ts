// Gemeinsamer Code der Edge Functions (F83, F44b): ein ganzes Konto löschen.
// Reihenfolge: erst die Kinder, dann die Sets des Kontos, dann alle Eltern, zuletzt die Konto-Zeile (alles weitere geht per
// on delete cascade mit: Lernstand, Punkte, Abzeichen, Ranglisten, Einladungen).
// Sets: private ohne Mitnutzer werden gelöscht. Geteilte (für alle freigegeben, Premium oder an Familien weitergegeben)
// gehen an das Betreiber-Konto, damit der Lernstand anderer Familien nicht verschwindet.
// deno-lint-ignore-file no-explicit-any

export type LoeschErgebnis = { ok: true; kinder: number } | { ok: false; fehler: string };

export async function kontoGanzLoeschen(admin: any, accountId: string, log = "konto_loeschen"): Promise<LoeschErgebnis> {
  const { data: kids } = await admin.from("profiles").select("id").eq("account_id", accountId).eq("role", "kid");
  for (const k of kids ?? []) {
    const { error } = await admin.auth.admin.deleteUser(k.id);
    if (error) { console.error(log + ": Kind", JSON.stringify({ message: error.message })); return { ok: false, fehler: "Das Konto konnte nicht vollständig gelöscht werden. Nichts weiter ist passiert; versuch es noch einmal." }; }
  }
  const { data: decks } = await admin.from("decks").select("id,visibility").eq("owner_account", accountId);
  const { data: shares } = await admin.from("deck_shares").select("deck_id").in("deck_id", (decks ?? []).map((d: { id: string }) => d.id));
  const sharedIds = new Set((shares ?? []).map((x: { deck_id: string }) => x.deck_id));
  const { data: op } = await admin.from("profiles").select("account_id").eq("is_operator", true).limit(1).maybeSingle();
  for (const d of decks ?? []) {
    const toOp = () => admin.from("decks").update({ owner_account: op!.account_id }).eq("id", d.id);
    const canMove = !!op?.account_id && op.account_id !== accountId;
    let r = (d.visibility !== "private" || sharedIds.has(d.id)) && canMove ? await toOp() : await admin.from("decks").delete().eq("id", d.id);
    // Der Datenbank-Wächter lehnt das Löschen ab, wenn eine andere Familie das Set noch lernt: dann geht es an den Betreiber
    if (r.error && r.error.code === "23503" && canMove) r = await toOp();
    if (r.error) { console.error(log + ": Set", JSON.stringify({ id: d.id, message: r.error.message })); return { ok: false, fehler: "Die Sets des Kontos konnten nicht aufgeräumt werden. Versuch es noch einmal." }; }
  }
  const { data: eltern } = await admin.from("profiles").select("id").eq("account_id", accountId).eq("role", "parent");
  for (const p of eltern ?? []) {
    const { error } = await admin.auth.admin.deleteUser(p.id);
    if (error) { console.error(log + ": Person", JSON.stringify({ message: error.message })); return { ok: false, fehler: "Das Konto konnte nicht gelöscht werden." }; }
  }
  const { error: aerr } = await admin.from("accounts").delete().eq("id", accountId);
  if (aerr) console.error(log + ": Konto-Zeile", JSON.stringify({ message: aerr.message }));
  return { ok: true, kinder: (kids ?? []).length };
}
