import { limits, decimalPattern } from "../shared/limits";
import { body as readBody } from "./http";
import { text } from "./ledger";
import type { Env } from "./auth";
import { balance, listEntries, saveEntry, removeEntry, getConfig } from "./ledger";
export async function mcp(request: Request, env: Env) {
  const caller = request.headers.get("oai-authenticated-user-id");
  // Trust identity headers only behind Sites' authenticated dispatch.
  if (env.SITES_MCP_ENABLED !== "true" || !caller)
    return Response.json(
      { error: "MCP requires Sites authentication; disabled in local mode." },
      { status: 401 },
    );
  const body = await readBody(request);
  const reply = (result: unknown) =>
    Response.json({ jsonrpc: "2.0", id: body.id, result });
  if (body.method === "server/discover")
    return reply({
      supportedVersions: ["2026-07-28"],
      capabilities: { tools: {} },
    });
  const tools: { name: string; description: string; inputSchema: Record<string, unknown> }[] = [
    { name: "get_identity", description: "取得目前已由 Sites 驗證的呼叫者 ID，供帳本擁有者設定 MCP 寫入權限。", inputSchema: { type: "object", properties: {} } },
    {
      name: "get_balance",
      description: "取得全部歷史欠款。",
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "get_config",
      description: "取得分類 ID、份數與幣別設定。",
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "get_entry",
      description: "依帳目 ID 查明細及版本。",
      inputSchema: {
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      },
    },
    {
      name: "list_entries",
      description: `查詢歷史帳目，最多回傳 ${limits.entries} 筆，未指定 days 時不限日期。`,
      inputSchema: {
        type: "object",
        properties: {
          days: { type: "integer", minimum: 1, maximum: limits.queryDays },
          query: { type: "string", maxLength: limits.query },
        },
      },
    },
  ];
  const canWrite = !!env.MCP_EDITOR_ID && caller === env.MCP_EDITOR_ID;
  if (canWrite)
    tools.push(
      {
        name: "save_entry",
        description:
          "建立或修改帳目。新增需要 request_id、payer、amount、currency、category_id；修改需 id、version，其餘可省略。amount 使用十進位字串。",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            version: { type: "integer" },
            request_id: { type: "string", maxLength: limits.requestId },
            payer: { type: "string", enum: ["A", "B"] },
            amount: { type: "string", pattern: decimalPattern, maxLength: limits.decimalText },
            currency: { type: "string", minLength: limits.currencyCode, maxLength: limits.currencyCode },
            category_id: { type: "integer", minimum: 1 },
            memo: { type: "string", maxLength: limits.memo },
          },
        },
      },
      {
        name: "delete_entry",
        description: "軟刪除帳目，須提供 id 與最新 version。",
        inputSchema: {
          type: "object",
          properties: { id: { type: "string" }, version: { type: "integer" } },
          required: ["id", "version"],
        },
      },
    );
  if (body.method === "tools/list") return reply({ tools });
  if (body.method === "tools/call") {
    try {
      const params = body.params;
      if (!params || typeof params !== "object" || Array.isArray(params)) throw Error("Invalid tool parameters.");
      const { arguments: input, name } = params as Record<string, unknown>;
      if (input != null && (typeof input !== "object" || Array.isArray(input))) throw Error("Invalid tool arguments.");
      const args = (input || {}) as Record<string, unknown>;
      let result;
      if (name === "get_identity") result = { caller_id: caller, can_write: canWrite };
      else if (name === "get_balance") result = await balance(env);
      else if (name === "get_config") {
        const { categories, currencies } = await getConfig(env);
        result = { categories, currencies };
      }
      else if (name === "get_entry")
        result = await env.DB.prepare(
          "SELECT * FROM entries WHERE id=? AND deleted_at IS NULL",
        )
          .bind(args.id)
          .first();
      else if (name === "list_entries")
        result = await listEntries(
          env,
          args.days ? String(args.days) : null,
          args.query == null ? null : text(args.query, limits.query),
        );
      else if (canWrite && name === "save_entry")
        result = await saveEntry(env, args, args.id == null ? undefined : text(args.id));
      else if (canWrite && name === "delete_entry")
        result = await removeEntry(env, text(args.id), args.version);
      else throw Error("Tool unavailable or permission denied.");
      return reply({
        content: [{ type: "text", text: JSON.stringify(result) }],
      });
    } catch (error) {
      return reply({
        isError: true,
        content: [{ type: "text", text: (error as Error).message }],
      });
    }
  }
  return Response.json({
    jsonrpc: "2.0",
    id: body.id,
    error: { code: -32601, message: "Method not found" },
  });
}
