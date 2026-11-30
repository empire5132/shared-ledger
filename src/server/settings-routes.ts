import type { Env } from "./auth";
import { ApiError } from "../shared/errors";
import { limits } from "../shared/limits";
import { text } from "./ledger";
import { json } from "./http";
export async function settingsResponse(path: string, method: string, input: Record<string, unknown>, env: Env) {
  if (path === "/api/settings" && method === "PATCH") {
    const a = text(input.name_a, limits.participantName),
      b = text(input.name_b, limits.participantName);
    if (!a || !b) throw new ApiError(400, "請輸入兩人稱呼。");
    await env.DB.prepare("UPDATE settings SET name_a=?,name_b=? WHERE id=1")
      .bind(a, b)
      .run();
    return json({ ok: true });
  }
  if (path === "/api/opening" && method === "POST") {
    const cents = Number(input.opening_cents);
    if (!Number.isSafeInteger(cents) || Math.abs(cents) > limits.cents)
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

  return null;
}
