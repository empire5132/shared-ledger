import { type Env, digest, verifyPassword, cookie } from "./auth";
import { ApiError } from "../shared/errors";
import { text } from "./ledger";
import { body, json } from "./http";
import { limits } from "../shared/limits";
export async function unlock(request: Request, env: Env) {
  if (!env.EDIT_PASSWORD_HASH || !env.SESSION_SECRET)
    throw new ApiError(503, "尚未完成密碼設定。");
  const input = await body(request);
  const key = await digest(
    request.headers.get("CF-Connecting-IP") || "local",
  );
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET failures=CASE WHEN window_at<? THEN 1 ELSE failures+1 END,window_at=CASE WHEN window_at<? THEN excluded.window_at ELSE window_at END",
  )
    .bind(key, now, now - limits.loginWindowMs, now - limits.loginWindowMs)
    .run();
  const attempt = await env.DB.prepare(
    "SELECT failures FROM attempts WHERE key=?",
  )
    .bind(key)
    .first<{ failures: number }>();
  if (attempt!.failures > limits.loginAttempts)
    throw new ApiError(429, "嘗試次數過多，請 15 分鐘後重試。");
  if (
    !(await verifyPassword(
      text(input.password, limits.password),
      env.EDIT_PASSWORD_HASH,
    ))
  )
    throw new ApiError(401, "密碼不正確。");
  await env.DB.prepare("DELETE FROM attempts WHERE key=?")
    .bind(key)
    .run();
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
  const days = Math.min(
    limits.sessionDays,
    Math.max(1, Number(env.SESSION_TTL_DAYS) || limits.sessionDays),
  );
  const seconds = input.remember === false ? 86400 : days * 86400;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at<?").bind(now),
    env.DB.prepare("INSERT INTO sessions VALUES(?,?,?)").bind(
      await digest(token + env.SESSION_SECRET),
      now + seconds * 1000,
      await digest(env.EDIT_PASSWORD_HASH),
    ),
  ]);
  return json({ ok: true }, 200, {
    "Set-Cookie": cookie(token, request, seconds),
  });

}

export async function logout(request: Request, env: Env) {
  const token = request.headers
    .get("Cookie")
    ?.match(/ledger_session=([a-f0-9]+)/)?.[1];
  if (token)
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?")
      .bind(await digest(token + env.SESSION_SECRET))
      .run();
  return json({ ok: true }, 200, {
    "Set-Cookie": cookie("", request, 0),
  });

}
