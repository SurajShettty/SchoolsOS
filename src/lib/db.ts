import "server-only";
import postgres from "postgres";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name}. Add it to .env.local (see README), then run "npm run db:setup".`);
  return v;
}

const globalForDb = globalThis as unknown as { __schoolsosSql?: postgres.Sql };

/**
 * Postgres client (Supabase). `prepare: false` keeps it compatible with Supabase's
 * transaction pooler, which you'd use when deploying to serverless hosting.
 */
export const sql =
  globalForDb.__schoolsosSql ??
  postgres(env("DATABASE_URL"), {
    prepare: false,
    max: 5,
    idle_timeout: 20,
    onnotice: () => {},
  });
if (process.env.NODE_ENV !== "production") globalForDb.__schoolsosSql = sql;

// ---------- Supabase Storage (private bucket for post photos) ----------

const BUCKET = "post-images";

function storageFetch(path: string, init: RequestInit = {}) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const base = new URL(env("SUPABASE_URL")).origin;
  return fetch(`${base}/storage/v1${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, ...init.headers },
    cache: "no-store",
  });
}

export async function uploadImage(name: string, data: ArrayBuffer, contentType: string) {
  const res = await storageFetch(`/object/${BUCKET}/${name}`, {
    method: "POST",
    headers: { "Content-Type": contentType },
    body: data,
  });
  if (!res.ok) throw new Error(`Photo upload failed (${res.status}): ${await res.text()}`);
}

export async function downloadImage(name: string): Promise<Response | null> {
  const res = await storageFetch(`/object/${BUCKET}/${name}`);
  return res.ok ? res : null;
}

export async function deleteImages(names: string[]) {
  if (!names.length) return;
  await storageFetch(`/object/${BUCKET}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: names }),
  });
}
