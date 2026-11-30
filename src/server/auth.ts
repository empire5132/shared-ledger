export interface Env {
  DB: D1Database;
  APP_ORIGIN: string;
  EDIT_PASSWORD_HASH: string;
  SESSION_SECRET: string;
  SESSION_TTL_DAYS?: string;
  MCP_EDITOR_ID?: string;
  SITES_MCP_ENABLED?: string;
}
const encoder = new TextEncoder();
export async function digest(value: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(value)),
    ),
  )
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: encoder.encode(salt),
      iterations: 100000,
      hash: "SHA-256",
    },
    key,
    256,
  );
  const actual = Array.from(new Uint8Array(bits))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
  let diff = actual.length ^ hash.length;
  for (let i = 0; i < actual.length; i++)
    diff |= actual.charCodeAt(i) ^ (hash.charCodeAt(i) || 0);
  return diff === 0;
}
export async function session(request: Request, env: Env) {
  const token = request.headers
    .get("Cookie")
    ?.match(/(?:^|;\s*)ledger_session=([a-f0-9]+)/)?.[1];
  if (!token || !env.SESSION_SECRET) return false;
  const row = await env.DB.prepare(
    "SELECT expires_at,password_version FROM sessions WHERE token_hash=?",
  )
    .bind(await digest(token + env.SESSION_SECRET))
    .first<{ expires_at: number; password_version: string }>();
  return (
    !!row &&
    row.expires_at > Date.now() &&
    row.password_version === (await digest(env.EDIT_PASSWORD_HASH))
  );
}
export function checkOrigin(request: Request, env: Env) {
  return request.headers.get("Origin") === env.APP_ORIGIN;
}
export function cookie(token: string, request: Request, seconds: number) {
  return `ledger_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}
