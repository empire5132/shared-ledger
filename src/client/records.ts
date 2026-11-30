import { limits } from "../shared/limits";
import type { Entry } from "../shared/types";
import { $, state, entries, money, name, escape, option, message, api, guard, date, field, edit, refresh } from "./shared";
function rowHtml(e: Entry) {
  const percent = Math.round((e.shares_a * 100) / (e.shares_a + e.shares_b));
  return `<div class="row-main"><strong>${escape(e.memo || e.category_name)}</strong><small>${escape(date(e.created_at))} · ${escape(name(e.payer))} 付款<br>${escape(e.category_name)} · ${escape(name("A"))} ${percent}% / ${escape(name("B"))} ${100 - percent}%${e.currency !== "TWD" ? `<br>${escape(e.currency)} ${escape(e.amount)} · 當時匯率 ${escape(e.rate)}` : ""}</small></div><div class="price">NT$ ${money(e.total_cents)}<small>${escape(name("A"))} ${money(e.a_cents)} · ${escape(name("B"))} ${money(e.b_cents)}</small></div>`;
}
export function renderRecords() {
  if ($("recent")) {
    $("recent").innerHTML =
      entries
        .slice(0, 4)
        .map((e) => `<article class="row">${rowHtml(e)}</article>`)
        .join("") || '<p class="note">尚無帳目，從右側記下第一筆。</p>';
    return;
  }
  const payer = $<HTMLSelectElement>("payer-filter"),
    category = $<HTMLSelectElement>("category-filter");
  const p = payer.value,
    c = category.value;
  payer.innerHTML =
    option("", "全部付款人") + option("A", name("A")) + option("B", name("B"));
  payer.value = p;
  category.innerHTML =
    option("", "全部分類") +
    [...new Map(entries.map((e) => [e.category_id, e.category_name])).entries()]
      .map(([id, n]) => option(id, n))
      .join("");
  category.value = c;
  const q = $<HTMLInputElement>("search").value.toLowerCase();
  const shown = entries.filter(
    (e) =>
      (!p || e.payer === p) &&
      (!c || String(e.category_id) === c) &&
      e.memo.toLowerCase().includes(q),
  );
  $("count").textContent = `${shown.length} 筆`;
  const root = $("records");
  root.innerHTML = "";
  for (const e of shown) {
    const row = document.createElement("article");
    row.className = "row";
    row.innerHTML = rowHtml(e);
    const actions = document.createElement("div");
    actions.className = "row-actions";
    const editButton = document.createElement("button");
    editButton.className = "secondary";
    editButton.textContent = "編輯";
    editButton.onclick = () => editEntry(e);
    const del = document.createElement("button");
    del.className = "secondary danger";
    del.textContent = "刪除";
    del.onclick = async () => {
      if (!guard() || !confirm("刪除此帳目？欠款將同步重新計算。")) return;
      try {
        await api("entries/" + e.id, "DELETE", { version: e.version });
        await refresh(true);
        message("帳目已刪除。");
      } catch (err) {
        message((err as Error).message, true);
      }
    };
    actions.append(editButton, del);
    row.append(actions);
    root.append(row);
  }
  if (!shown.length)
    root.innerHTML = '<p class="note">沒有符合條件的帳目。</p>';
}
function editEntry(e: Entry) {
  const fields =
    `<label>付款人<select name="payer">${["A", "B"].map((p) => option(p, name(p))).join("")}</select></label>` +
    field(
      "原幣金額",
      "amount",
      e.amount,
      "number",
      'min="0.000001" step="any"',
    ) +
    `<label>分類<select name="category_id">${state.categories
      .filter((c) => c.active || c.id === e.category_id)
      .map((c) =>
        option(
          c.id,
          c.id === e.category_id
            ? `${e.category_name}（保留當時份數）`
            : c.name,
        ),
      )
      .join(
        "",
      )}</select></label><label>幣別<select name="currency">${state.currencies
        .filter((c) => c.active || c.code === e.currency)
        .map((c) => option(c.code, c.code))
        .join("")}</select></label>` +
    field("備註", "memo", e.memo, "text", `maxlength="${limits.memo}"`) +
    `<p class="note">建立於 ${escape(date(e.created_at))}。未更換分類／幣別時，沿用當時份數與匯率。</p>`;
  edit("修改帳目", fields, async (data) => {
    await api("entries/" + e.id, "PATCH", { ...data, version: e.version });
  });
  if (state.editable) {
    const f = $<HTMLFormElement>("editor-form");
    for (const key of ["payer", "category_id", "currency"] as const)
      (f.elements.namedItem(key) as HTMLSelectElement).value = String(e[key]);
    (f.elements.namedItem("memo") as HTMLInputElement).required = false;
  }
}

export function setupRecords() {
  if (document.body.dataset.page === "records") {
    ["payer-filter", "category-filter", "search"].forEach((id) =>
      $(id).addEventListener("input", renderRecords),
    );
  }

}
