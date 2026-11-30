import { assets } from "../generated/assets";
import {
  type Env,
  session,
  checkOrigin,
  verifyPassword,
  digest,
  cookie,
} from "./auth";
import {
  ApiError,
  text,
  balance,
  listEntries,
  saveEntry,
  removeEntry,
  saveCategory,
  categoryLabel,
  saveCurrency,
} from "./ledger";
import { mcp } from "./mcp";
import { ensureLedger } from "./initialize";
import { refreshRates } from "./exchange-rates";
function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}
async function body(request: Request) {
  if (Number(request.headers.get("Content-Length") || 0) > 20000)
    throw new ApiError(413, "資料過大。");
  const raw = await request.text();
  if (raw.length > 20000) throw new ApiError(413, "資料過大。");
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw Error();
    return data as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "JSON 格式錯誤。");
  }
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url),
        path = url.pathname,
        method = request.method;
      if (path.startsWith("/api/") || path === "/mcp") await ensureLedger(env);
      if (path === "/mcp" && method === "POST") return await mcp(request, env);
      if (!path.startsWith("/api/")) {
        const asset = assets[path];
        if (asset && method === "GET")
          return new Response(asset.body, {
            headers: {
              "Content-Type": asset.type,
              "X-Content-Type-Options": "nosniff",
              "X-Robots-Tag": "noindex, nofollow",
              "Content-Security-Policy":
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
            },
          });
        return new Response("Not found", { status: 404 });
      }
      if (method === "GET") {
        if (path === "/api/state") {
          const [categories, currencies, b, editable] = await Promise.all([
            env.DB.prepare("SELECT * FROM categories").all(),
            env.DB.prepare("SELECT * FROM currencies").all(),
            balance(env),
            session(request, env),
          ]);
          return json({
            categories: categories.results.map(category => ({...category, name: categoryLabel(category, b.settings!)})),
            currencies: currencies.results,
            ...b,
            editable,
          });
        }
        if (path === "/api/entries")
          return json(
            await listEntries(
              env,
              url.searchParams.get("days"),
              url.searchParams.get("q"),
            ),
          );
        if (path === "/api/backup") {
          const [settings, categories, currencies, entries] = await Promise.all(
            ["settings", "categories", "currencies", "entries"].map((table) =>
              env.DB.prepare("SELECT * FROM " + table).all(),
            ),
          );
          return json(
            {
              format: "shared-ledger-v2",
              exported_at: new Date().toISOString(),
              settings: settings.results,
              categories: categories.results,
              currencies: currencies.results,
              entries: entries.results,
            },
            200,
            {
              "Content-Disposition":
                'attachment; filename="ledger-backup.json"',
            },
          );
        }
        if (path === "/api/export") {
          const rows = (
            await env.DB.prepare(
              "SELECT * FROM entries ORDER BY created_at",
            ).all()
          ).results;
          const cols = [
            "id",
            "payer",
            "amount",
            "currency",
            "rate",
            "category_name",
            "shares_a",
            "shares_b",
            "total_cents",
            "a_cents",
            "b_cents",
            "impact_cents",
            "memo",
            "created_at",
            "updated_at",
            "deleted_at",
          ];
          const escape = (v: unknown) =>
            '"' +
            String(v ?? "")
              .replace(/^([=+@\-\t\r])/, "\u0027$1")
              .replaceAll('"', '""') +
            '"';
          return new Response(
            "\ufeff" +
              cols.join(",") +
              "\r\n" +
              rows
                .map((r) => cols.map((c) => escape(r[c])).join(","))
                .join("\r\n"),
            {
              headers: {
                "Content-Type": "text/csv; charset=utf-8",
                "Content-Disposition": 'attachment; filename="entries.csv"',
                "Cache-Control": "no-store",
              },
            },
          );
        }
        throw new ApiError(404, "找不到 API。");
      }
      if (!checkOrigin(request, env))
        throw new ApiError(403, "請從帳本網站送出操作。");
      if (path === "/api/session" && method === "POST") {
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
          .bind(key, now, now - 900000, now - 900000)
          .run();
        const attempt = await env.DB.prepare(
          "SELECT failures FROM attempts WHERE key=?",
        )
          .bind(key)
          .first<{ failures: number }>();
        if (attempt!.failures > 10)
          throw new ApiError(429, "嘗試次數過多，請 15 分鐘後重試。");
        if (
          !(await verifyPassword(
            text(input.password, 200),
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
          30,
          Math.max(1, Number(env.SESSION_TTL_DAYS) || 30),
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
      if (!(await session(request, env)))
        throw new ApiError(401, "請先解鎖編輯。");
      if (path === "/api/logout" && method === "POST") {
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
      const input = await body(request);
      if (path === "/api/entries" && method === "POST")
        return json(await saveEntry(env, input), 201);
      const entry = path.match(/^\/api\/entries\/([^/]+)$/);
      if (entry && method === "PATCH")
        return json(await saveEntry(env, input, entry[1]));
      if (entry && method === "DELETE")
        return json(await removeEntry(env, entry[1], input.version));
      if (path === "/api/categories" && method === "POST")
        return json(await saveCategory(env, input), 201);
      const cat = path.match(/^\/api\/categories\/([^/]+)$/);
      if (cat && method === "PATCH")
        return json(await saveCategory(env, input, cat[1]));
      if (path === "/api/currencies/refresh" && method === "POST")
        return json(await refreshRates(env));
      if (path === "/api/currencies" && method === "POST")
        return json(await saveCurrency(env, input));
      if (path === "/api/settings" && method === "PATCH") {
        const a = text(input.name_a, 40),
          b = text(input.name_b, 40);
        if (!a || !b) throw new ApiError(400, "請輸入兩人稱呼。");
        await env.DB.prepare("UPDATE settings SET name_a=?,name_b=? WHERE id=1")
          .bind(a, b)
          .run();
        return json({ ok: true });
      }
      if (path === "/api/opening" && method === "POST") {
        const cents = Number(input.opening_cents);
        if (!Number.isSafeInteger(cents) || Math.abs(cents) > 1000000000000)
          throw new ApiError(400, "期初金額無效。");
        const result = await env.DB.prepare(
          "UPDATE settings SET opening_cents=?,opening_at=? WHERE id=1 AND NOT EXISTS(SELECT 1 FROM entries)",
        )
          .bind(cents, new Date().toISOString())
          .run();
        if (!result.meta.changes)
          throw new ApiError(409, "已有帳目，不能重新設定期初餘額。");
        return json({ ok: true });
      }
      throw new ApiError(404, "找不到 API。");
    } catch (error) {
      if (error instanceof ApiError)
        return json({ error: error.message }, error.status);
      if (error instanceof Error && /金額|匯率|份數|付款人/.test(error.message))
        return json({ error: error.message }, 400);
      console.error(error);
      return json({ error: "服務暫時無法完成操作，請稍後重試。" }, 500);
    }
  },
};
