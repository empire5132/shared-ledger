import type { Env } from "./auth";
import { json } from "./http";
export async function exportResponse(path: string, env: Env) {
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

  return null;
}
