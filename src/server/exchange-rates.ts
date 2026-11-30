import type { Env } from "./auth";
import { ApiError } from "../shared/errors";
import { limits } from "../shared/limits";
import { decimal } from "./calculation";

export const CBC_URL = "https://cpx.cbc.gov.tw/API/DataAPI/Get?FileName=BP01D01";
type Quote = { code: string; rate: string; date: string };
function positive(value: unknown): [bigint, bigint] | null {
  if (typeof value !== "string") return null;
  try {
    const result = decimal(value);
    return result[0] > 0n ? result : null;
  } catch { return null; }
}
function rateString(n: bigint, d: bigint) {
  const precision = 10n ** BigInt(limits.decimalFraction);
  const rounded = (n * precision + d / 2n) / d;
  if (rounded <= 0n) return null;
  const value = `${rounded / precision}.${String(rounded % precision).padStart(limits.decimalFraction, "0")}`;
  return positive(value) ? value.replace(/\.?0+$/, "") : null;
}
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}
export function parseRates(payload: unknown, codes: string[]): { quotes: Quote[]; skipped: string[]; date: string } {
  const data = record(record(payload).data);
  const columns = record(data.structure).Table1;
  const rows = data.dataSets;
  if (!Array.isArray(columns) || !Array.isArray(rows)) throw new Error("Unexpected CBC format");
  const pairs = columns.map((column: unknown) => {
    const label = record(column).data;
    return typeof label === "string" ? label.trim().match(/([A-Z]{3})\/([A-Z]{3})$/)?.slice(1) : undefined;
  });
  const twdIndex = pairs.findIndex((p: string[] | undefined) => p?.[0] === "NTD" && p[1] === "USD");
  if (twdIndex < 0) throw new Error("Missing TWD column");
  // Use a single observation date for cross rates. Never fall back to an ancient
  // observation for discontinued or temporarily unavailable currencies.
  const row = rows.filter((r: unknown): r is [string, ...unknown[]] => Array.isArray(r) && typeof r[0] === "string" && /^\d{8}$/.test(r[0]) && !!positive(r[twdIndex + 1]))
    .sort((a, b) => b[0].localeCompare(a[0]))[0];
  if (!row) throw new Error("Missing dated rates");
  const date = `${row[0].slice(0, 4)}-${row[0].slice(4, 6)}-${row[0].slice(6, 8)}`;
  const parsedDate = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || parsedDate.getTime() > Date.now() + 86400000)
    throw new Error("Invalid observation date");
  const [tn, td] = positive(row[twdIndex + 1])!;
  const quotes: Quote[] = [], skipped: string[] = [];
  for (const code of codes) {
    if (code === "TWD") continue;
    let rate: string | null = null;
    if (code === "USD") rate = rateString(tn, td);
    else {
      const index = pairs.findIndex((p: string[] | undefined) => p && (p[0] === code && p[1] === "USD" || p[0] === "USD" && p[1] === code));
      const value = index < 0 ? null : positive(row[index + 1]);
      if (value) {
        const [n, d] = value;
        rate = pairs[index]![0] === code ? rateString(tn * d, td * n) : rateString(tn * n, td * d);
      }
    }
    if (rate) quotes.push({ code, rate, date });
    else skipped.push(code);
  }
  return { quotes, skipped, date };
}
export async function refreshRates(env: Env) {
  const currencies = await env.DB.prepare("SELECT code FROM currencies WHERE active=1 AND code<>'TWD'").all<{ code: string }>();
  if (!currencies.results.length) throw new ApiError(400, "沒有可更新的外幣，請先新增幣別。");
  let result: ReturnType<typeof parseRates>;
  try {
    const response = await fetch(CBC_URL, { signal: AbortSignal.timeout(15000), headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`CBC HTTP ${response.status}`);
    result = parseRates(await response.json(), currencies.results.map(c => c.code));
  } catch {
    throw new ApiError(502, "無法取得有效的央行匯率，原值未變更；請稍後重試或手動調整。");
  }
  const fetchedAt = new Date().toISOString();
  if (result.quotes.length) await env.DB.batch(result.quotes.map(q => env.DB.prepare(
    "UPDATE currencies SET rate=?,rate_source='cbc',rate_date=?,rate_fetched_at=? WHERE code=? AND active=1",
  ).bind(q.rate, q.date, fetchedAt, q.code)));
  return { updated: result.quotes.map(q => q.code), skipped: result.skipped, date: result.date, fetched_at: fetchedAt };
}
