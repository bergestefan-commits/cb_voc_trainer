// Minimaler Ersatz für @supabase/supabase-js, nur für supabase/tests/personen.test.ts (Edge Function "personen").
// Tokens haben die Form "Bearer tok-<uid>"; alles andere ist nicht angemeldet.
export type Profile = { id: string; username: string; display_name: string; role: string; account_id: string };
export const db = { accounts: [] as { id: string; type: string }[], profiles: [] as Profile[], users: [] as { id: string; email: string; password: string; app_metadata: unknown; user_metadata: unknown }[], seq: 0, createError: null as null | { message: string; status?: number; code?: string } };

function query(rows: Record<string, unknown>[]) {
  let list = rows.slice(); let head = false; let count = false;
  const q: any = {
    select(_cols: string, o?: { count?: string; head?: boolean }) { head = !!o?.head; count = !!o?.count; return q; },
    eq(k: string, v: unknown) { list = list.filter((r) => r[k] === v); return q; },
    maybeSingle() { return Promise.resolve({ data: list[0] ?? null, error: null }); },
    then(res: (v: unknown) => unknown) { return Promise.resolve({ data: head ? null : list, count: count ? list.length : null, error: null }).then(res); },
  };
  return q;
}

export function createClient(_url: string, _key: string, opts: { global?: { headers?: Record<string, string> }; auth?: unknown } = {}) {
  const header = opts.global?.headers?.Authorization;
  return {
    auth: {
      getUser: () => {
        const m = /^bearer tok-(.+)$/i.exec(header ?? "");
        const u = m && db.profiles.find((p) => p.id === m[1]);
        return Promise.resolve(u ? { data: { user: { id: u.id } }, error: null } : { data: { user: null }, error: { message: "bad token" } });
      },
      admin: {
        createUser: (a: { email: string; password: string; email_confirm?: boolean; app_metadata: { account_id: string; role: string }; user_metadata: { display_name: string } }) => {
          if (db.createError) return Promise.resolve({ data: null, error: db.createError });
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
          return Promise.resolve({ error: null });
        },
      },
    },
    from: (t: string) => query((t === "profiles" ? db.profiles : t === "accounts" ? db.accounts : []) as unknown as Record<string, unknown>[]),
  };
}
