import { json, body } from "./http";
import { exportResponse } from "./exports";
import { unlock, logout } from "./session-routes";
import { settingsResponse } from "./settings-routes";
import { assets } from "../generated/assets";
import {
  type Env,
  session,
  checkOrigin,
} from "./auth";
import {
  ApiError,
  balance,
  listEntries,
  saveEntry,
  removeEntry,
  saveCategory,
  getConfig,
  saveCurrency,
} from "./ledger";
import { mcp } from "./mcp";
import { ensureLedger } from "./initialize";
import { refreshRates } from "./exchange-rates";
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
          const [config, editable] = await Promise.all([getConfig(env), session(request, env)]);
          return json({ ...config, ...await balance(env, config.settings), editable });
        }
        if (path === "/api/entries")
          return json(
            await listEntries(
              env,
              url.searchParams.get("days"),
              url.searchParams.get("q"),
            ),
          );
        const exported = await exportResponse(path, env);
        if (exported) return exported;
        throw new ApiError(404, "找不到 API。");
      }
      if (!checkOrigin(request, env))
        throw new ApiError(403, "請從帳本網站送出操作。");
      if (path === "/api/session" && method === "POST") {
        return await unlock(request, env);
      }
      if (!(await session(request, env)))
        throw new ApiError(401, "請先解鎖編輯。");
      if (path === "/api/logout" && method === "POST") {
        return await logout(request, env);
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
      const settings = await settingsResponse(path, method, input, env);
      if (settings) return settings;
      throw new ApiError(404, "找不到 API。");
    } catch (error) {
      if (error instanceof ApiError)
        return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: "服務暫時無法完成操作，請稍後重試。" }, 500);
    }
  },
};
