// Minimaler Ersatz für @supabase/supabase-js, nur für supabase/tests/personen.test.ts (Edge Function "personen").
// Tokens haben die Form "Bearer tok-<uid>"; alles andere ist nicht angemeldet.
export type Profile = { id: string; username: string; display_name: string; role: string; account_id: string; is_operator?: boolean };
export const db = { unconfirmed: [] as { account_id: string }[], inactive: [] as { account_id: string; last_activity: string | null; notice_at: string | null }[], emails: {} as Record<string, string>, tables: {} as Record<string, Record<string, unknown>[]>, settings: {} as Record<string, unknown>, accounts: [] as { id: string; type: string }[], profiles: [] as Profile[], users: [] as { id: string; email: string; password: string; app_metadata: unknown; user_metadata: unknown }[], seq: 0, decks: [] as { id: string; owner_account: string; visibility: string }[], shares: [] as { deck_id: string; account_id: string }[], blockDelete: [] as string[], pending: [] as { email: string; nonce: string; account_id: string }[], createError: null as null | { message: string; status?: number; code?: string } };

function query(rows: Record<string, unknown>[]) {
  let list = rows.slice(); let head = false; let count = false; let rng: [number, number] | null = null;
  const q: any = {
    select(_cols: string, o?: { count?: string; head?: boolean }) { head = !!o?.head; count = !!o?.count; return q; },
    eq(k: string, v: unknown) { list = list.filter((r) => r[k] === v); return q; },
    in(k: string, v: unknown[]) { list = list.filter((r) => v.includes(r[k])); return q; },
    order() { return q; },
    range(a: number, b: number) { rng = [a, b]; return q; },
    limit(n: number) { list = list.slice(0, n); return q; },
    maybeSingle() { return Promise.resolve({ data: list[0] ?? null, error: null }); },
    then(res: (v: unknown) => unknown) { const out = rng ? list.slice(rng[0], rng[1] + 1) : list; return Promise.resolve({ data: head ? null : out, count: count ? list.length : null, error: null }).then(res); },
  };
  return q;
}

export const rpcs: Record<string, (args: Record<string, unknown>) => unknown> = {};   // F46a: je Test eigene Antworten

export function createClient(_url: string, _key: string, opts: { global?: { headers?: Record<string, string> }; auth?: unknown } = {}) {
  const header = opts.global?.headers?.Authorization;
  return {
    auth: {
      getUser: () => {
        const m = /^bearer tok-(.+)$/i.exec(header ?? "");
        const u = m && db.profiles.find((p) => p.id === m[1]);
        return Promise.resolve(u ? { data: { user: { id: u.id, email: u.id + "@mail.de" } }, error: null } : { data: { user: null }, error: { message: "bad token" } });
      },
      signInWithPassword: (a: { email: string; password: string }) => Promise.resolve(a.password === "richtig" ? { data: {}, error: null } : { data: null, error: { message: "Invalid login credentials" } }),
      admin: {
        getUserById: (id: string) => Promise.resolve({ data: { user: { id, email: db.emails[id] ?? null } }, error: null }),   // F44b
        createUser: (a: { email: string; password: string; email_confirm?: boolean; app_metadata: { account_id: string; role: string }; user_metadata: { display_name: string; kid_nonce?: string } }) => {
          if (db.createError) return Promise.resolve({ data: null, error: db.createError });
          // wie der Trigger handle_new_user(): Kind nur mit passender Zeile in kid_pending (app_metadata kommt in echt zu spät an)
          const pi = db.pending.findIndex((x) => x.email === a.email && x.nonce === (a.user_metadata as { kid_nonce?: string }).kid_nonce);
          if (pi < 0) return Promise.resolve({ data: null, error: { message: "Database error creating new user", status: 500, code: "unexpected_failure" } });
          db.pending.splice(pi, 1);
          if (db.users.some((x) => x.email === a.email)) return Promise.resolve({ data: null, error: { message: "A user with this email address has already been registered" } });
          const id = crypto.randomUUID();
          db.users.push({ id, email: a.email, password: a.password, app_metadata: a.app_metadata, user_metadata: a.user_metadata });
          db.profiles.push({ id, username: a.email.split("@")[0], display_name: a.user_metadata.display_name, role: a.app_metadata.role, account_id: a.app_metadata.account_id });
          return Promise.resolve({ data: { user: { id } }, error: null });
        },
        updateUserById: (id: string, a: { password: string }) => {
          const x = db.users.find((u) => u.id === id); if (x) x.password = a.password;
          return Promise.resolve({ error: null });
        },
        deleteUser: (id: string) => {
          db.profiles = db.profiles.filter((p) => p.id !== id); db.users = db.users.filter((u) => u.id !== id);
          return Promise.resolve({ error: null as null | { message: string } });
        },
      },
    },
    // is_admin() für vokabeln-set/-saetze/-foto: Betreiber ist, wer ein Profil mit is_operator hat
    rpc: (name: string, args: Record<string, unknown> = {}) => {
      if (rpcs[name]) {   // wirft die Antwort, kommt sie wie ein Datenbankfehler zurück
        try { return Promise.resolve({ data: rpcs[name](args), error: null }); } catch (e) { return Promise.resolve({ data: null, error: e as { message: string; code?: string } }); }
      }
      const m = /^bearer tok-(.+)$/i.exec(header ?? ""); const u = m && db.profiles.find((p) => p.id === m[1]);
      if (name === "inactive_accounts") return Promise.resolve({ data: db.inactive, error: null });   // F44b
      if (name === "unconfirmed_signups") return Promise.resolve({ data: db.unconfirmed, error: null });   // F46b
      return Promise.resolve(name === "is_admin" ? { data: !!(u && u.is_operator), error: null } : { data: null, error: { message: "unbekannt" } });
    },
    from: (t: string) => t === "accounts" || t === "decks" ? {
      select: () => query((t === "accounts" ? db.accounts : db.decks) as unknown as Record<string, unknown>[]),
      delete: () => ({ eq: (_k: string, v: string) => {
        if (t === "decks" && db.blockDelete.includes(v)) return Promise.resolve({ error: { code: "23503", message: "in Benutzung" } });
        if (t === "accounts") db.accounts = db.accounts.filter((x) => x.id !== v); else db.decks = db.decks.filter((x) => x.id !== v);
        return Promise.resolve({ error: null });
      } }),
      update: (a: Record<string, unknown>) => ({ eq: (_k: string, v: string) => {
        if (t === "accounts") { db.accounts.filter((x) => x.id === v).forEach((x) => Object.assign(x, a)); return Promise.resolve({ error: null }); }
        db.decks.filter((x) => x.id === v).forEach((x) => { x.owner_account = a.owner_account as string; }); return Promise.resolve({ error: null });
      } }),
    } : t === "deck_shares" ? { select: () => query(db.shares as unknown as Record<string, unknown>[]) } : t === "kid_pending" ? {
      delete: () => ({ eq: (_k: string, v: string) => { db.pending = db.pending.filter((x) => x.email !== v); return Promise.resolve({ error: null }); } }),
      insert: (row: { email: string; nonce: string; account_id: string }) => { db.pending.push(row); return Promise.resolve({ error: null }); },
    } : query((t === "profiles" ? db.profiles : t === "accounts" ? db.accounts : t === "app_settings" ? [db.settings] : db.tables[t] ?? []) as unknown as Record<string, unknown>[]),
  };
}
