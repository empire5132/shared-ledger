import { calculate, decimal } from "./calculation";
import type { Env } from "./auth";
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function text(value: unknown, max = 200) {
  if (typeof value !== "string" || value.length > max)
    throw new ApiError(400, "文字格式或長度不符。");
  return value.trim();
}
export function categoryId(value: unknown): number {
  if (typeof value !== "number" && (typeof value !== "string" || !/^[1-9]\d*$/.test(value)))
    throw new ApiError(400, "分類 ID 須為正整數。");
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new ApiError(400, "分類 ID 須為正整數。");
  return id;
}
// Explicit display modes act as templates. Custom category names and entry snapshots are literal.
export function categoryLabel(
  category: Record<string, any>,
  settings: Record<string, any>,
) {
  if (category.name_mode === "participant_a_full")
    return `${settings.name_a || "Alice"} 全出`;
  if (category.name_mode === "participant_b_full")
    return `${settings.name_b || "Bob"} 全出`;
  return category.name as string;
}
export async function balance(env: Env) {
  const settings = await env.DB.prepare(
    "SELECT * FROM settings WHERE id=1",
  ).first();
  const sum = await env.DB.prepare(
    "SELECT COALESCE(SUM(impact_cents),0) AS cents FROM entries WHERE deleted_at IS NULL",
  ).first<{ cents: number }>();
  return { cents: Number(settings!.opening_cents) + sum!.cents, settings };
}
export async function listEntries(
  env: Env,
  days: string | null,
  query: string | null = null,
) {
  let sql = "SELECT * FROM entries WHERE deleted_at IS NULL";
  const args: unknown[] = [];
  if (days) {
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1 || n > 36600)
      throw new ApiError(400, "天數無效。");
    sql += " AND created_at>=?";
    args.push(new Date(Date.now() - n * 86400000).toISOString());
  }
  if (query) {
    sql += " AND memo LIKE ?";
    args.push("%" + query.slice(0, 100) + "%");
  }
  return (
    await env.DB.prepare(sql + " ORDER BY created_at DESC LIMIT 2000")
      .bind(...args)
      .all()
  ).results;
}
export async function saveEntry(
  env: Env,
  input: Record<string, unknown>,
  id?: string,
) {
  const old = id
    ? await env.DB.prepare(
        "SELECT * FROM entries WHERE id=? AND deleted_at IS NULL",
      )
        .bind(id)
        .first<Record<string, any>>()
    : null;
  if (id && !old) throw new ApiError(404, "帳目不存在。");
  const selectedCategoryId = categoryId(input.category_id ?? old?.category_id),
    currency = text(input.currency ?? old?.currency, 3);
  const category = await env.DB.prepare("SELECT * FROM categories WHERE id=?")
    .bind(selectedCategoryId)
    .first<Record<string, any>>();
  const curr = await env.DB.prepare("SELECT * FROM currencies WHERE code=?")
    .bind(currency)
    .first<Record<string, any>>();
  if (
    !category ||
    (!category.active && (!old || old.category_id !== selectedCategoryId)) ||
    !curr ||
    (!curr.active && (!old || old.currency !== currency))
  )
    throw new ApiError(400, "分類或幣別不存在或已停用。");
  const sharesA =
      old && old.category_id === selectedCategoryId ? old.shares_a : category.shares_a,
    sharesB =
      old && old.category_id === selectedCategoryId ? old.shares_b : category.shares_b;
  const settings = await env.DB.prepare("SELECT name_a,name_b FROM settings WHERE id=1").first();
  const categoryName =
    old && old.category_id === selectedCategoryId ? old.category_name : categoryLabel(category, settings!);
  const rate = old && old.currency === currency ? old.rate : curr.rate;
  const payer = text(input.payer ?? old?.payer, 1),
    amount = text(input.amount ?? old?.amount, 30),
    memo = text(input.memo ?? old?.memo ?? "", 500);
  const values = calculate(amount, rate, sharesA, sharesB, payer);
  const now = new Date().toISOString();
  if (old) {
    if (input.version !== old.version)
      throw new ApiError(409, "這筆帳已被修改，請重新載入。");
    const result = await env.DB.prepare(
      "UPDATE entries SET payer=?,amount=?,currency=?,rate=?,category_id=?,category_name=?,shares_a=?,shares_b=?,total_cents=?,a_cents=?,b_cents=?,impact_cents=?,memo=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND deleted_at IS NULL",
    )
      .bind(
        payer,
        amount,
        currency,
        rate,
        selectedCategoryId,
        categoryName,
        sharesA,
        sharesB,
        values.total_cents,
        values.a_cents,
        values.b_cents,
        values.impact_cents,
        memo,
        now,
        id,
        old.version,
      )
      .run();
    if (result.meta.changes !== 1)
      throw new ApiError(409, "這筆帳已被修改，請重新載入。");
  } else {
    id = crypto.randomUUID();
    const requestId = text(input.request_id, 100);
    if (!requestId) throw new ApiError(400, "缺少防重複識別碼。");
    const existing = await env.DB.prepare(
      "SELECT id FROM entries WHERE request_id=?",
    )
      .bind(requestId)
      .first<{ id: string }>();
    if (existing) return existing;
    await env.DB.prepare(
      "INSERT INTO entries(id,request_id,payer,amount,currency,rate,category_id,category_name,shares_a,shares_b,total_cents,a_cents,b_cents,impact_cents,memo,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(request_id) DO NOTHING",
    )
      .bind(
        id,
        requestId,
        payer,
        amount,
        currency,
        rate,
        selectedCategoryId,
        categoryName,
        sharesA,
        sharesB,
        values.total_cents,
        values.a_cents,
        values.b_cents,
        values.impact_cents,
        memo,
        now,
        now,
      )
      .run();
    return await env.DB.prepare("SELECT id FROM entries WHERE request_id=?")
      .bind(requestId)
      .first();
  }
  return { id };
}
export async function removeEntry(env: Env, id: string, version: unknown) {
  if (!Number.isInteger(version)) throw new ApiError(400, "缺少帳目版本。");
  const result = await env.DB.prepare(
    "UPDATE entries SET deleted_at=?,version=version+1 WHERE id=? AND version=? AND deleted_at IS NULL",
  )
    .bind(new Date().toISOString(), id, version)
    .run();
  if (result.meta.changes !== 1)
    throw new ApiError(409, "帳目已變更或刪除，請重新載入。");
  return { ok: true };
}
export async function saveCategory(
  env: Env,
  data: Record<string, unknown>,
  id?: string,
) {
  let name = text(data.name, 80);
  const a = Number(data.shares_a),
    b = Number(data.shares_b);
  if (!name) throw new ApiError(400, "請輸入名稱。");
  calculate("1", "1", a, b, "A");
  if (id !== undefined) {
    const numericId = categoryId(id);
    const existing = await env.DB.prepare("SELECT * FROM categories WHERE id=?").bind(numericId).first();
    if (!existing) throw new ApiError(404, "分類不存在。");
    const settings = await env.DB.prepare("SELECT name_a,name_b FROM settings WHERE id=1").first();
    // Unchanged automatic labels remain automatic; custom edits become literal.
    const mode = name === categoryLabel(existing, settings!) ? String(existing.name_mode) : "custom";
    if (mode !== "custom") name = String(existing.name);
    await env.DB.prepare(
      "UPDATE categories SET name=?,shares_a=?,shares_b=?,active=?,name_mode=? WHERE id=?",
    ).bind(name, a, b, data.active === false ? 0 : 1, mode, numericId).run();
    return { id: numericId };
  }
  return await env.DB.prepare(
    "INSERT INTO categories(name,shares_a,shares_b) VALUES(?,?,?) RETURNING id",
  ).bind(name, a, b).first<{ id: number }>();
}
export async function saveCurrency(env: Env, data: Record<string, unknown>) {
  const code = text(data.code, 3).toUpperCase(),
    name = text(data.name, 30),
    rate = text(data.rate, 30);
  if (!/^[A-Z]{3}$/.test(code) || !name)
    throw new ApiError(400, "請填寫三碼幣別與名稱。");
  if (decimal(rate)[0] <= 0n) throw new ApiError(400, "匯率須大於 0。");
  if (code === "TWD" && rate !== "1")
    throw new ApiError(400, "台幣匯率固定為 1。");
  await env.DB.prepare(
    "INSERT INTO currencies(code,name,rate,active,rate_source) VALUES(?,?,?,1,'manual') ON CONFLICT(code) DO UPDATE SET name=excluded.name,rate=excluded.rate,active=excluded.active,rate_source='manual',rate_date=NULL,rate_fetched_at=NULL",
  )
    .bind(code, name, rate)
    .run();
  return { code };
}
