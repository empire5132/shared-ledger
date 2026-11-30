import type { Category, Currency, RatesResult } from "../shared/types";
import { limits } from "../shared/limits";
import { isValidShares } from "../shared/shares";
import { currencyOptions, searchCurrencies } from "./currencies";
import { $, state, money, name, escape, option, api, guard, date, field, edit, refresh } from "./shared";
export function renderSettings() {
  const root = $("categories");
  root.innerHTML = "";
  for (const c of state.categories) {
    const percent = Math.round((c.shares_a * 100) / (c.shares_a + c.shares_b));
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `<div class="row-main"><strong>${escape(c.name)}${c.active ? "" : "（已停用）"}</strong><div class="ratio">${escape(name("A"))} ${percent}% · ${escape(name("B"))} ${100 - percent}%</div><div class="bar"><span style="width:${percent}%"></span></div></div>`;
    const b = document.createElement("button");
    b.className = "secondary";
    b.textContent = "編輯";
    b.onclick = () => editCategory(c);
    row.append(b);
    root.append(row);
  }
  const currencies = $("currencies");
  currencies.innerHTML = "";
  for (const c of state.currencies) {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `<div class="row-main"><strong>${escape(c.code)} · ${escape(c.name)}</strong><small>1 ${escape(c.code)} ＝ NT$ ${escape(c.rate)}</small><small>${c.rate_source === "cbc" ? `中央銀行 · 資料日期 ${escape(c.rate_date)} · 抓取於 ${escape(date(c.rate_fetched_at!))}${Date.now() - Date.parse(c.rate_date!) > 7 * 86400000 ? " · 資料已超過 7 天，請確認是否適用" : ""}` : c.code === "TWD" ? "固定匯率" : "手動／預設匯率"}</small></div>`;
    if (c.code !== "TWD") {
      const b = document.createElement("button");
      b.className = "secondary";
      b.textContent = "調整";
      b.onclick = () => editCurrency(c);
      row.append(b);
    }
    currencies.append(row);
  }
  $("names").textContent =
    `${name("A")} ／ ${name("B")}；期初：${state.settings.opening_cents === 0 ? "0 元" : state.settings.opening_cents > 0 ? name("B") + " 欠 " + name("A") + " " + money(state.settings.opening_cents) : name("A") + " 欠 " + name("B") + " " + money(-state.settings.opening_cents)}。`;
}
function editCategory(c?: Category) {
  edit(
    c ? "編輯分類" : "新增分類",
    field("分類名稱", "name", c?.name || "", "text", `maxlength="${limits.categoryName}"`) +
    '<div class="form-row">' +
    field(
      name("A") + " 負擔份數",
      "shares_a",
      c?.shares_a ?? 1,
      "number",
      `min="0" max="${limits.shares}" step="1"`,
    ) +
    field(
      name("B") + " 負擔份數",
      "shares_b",
      c?.shares_b ?? 1,
      "number",
      `min="0" max="${limits.shares}" step="1"`,
    ) +
    '</div><div id="fraction" class="preview"></div>' +
    (c
      ? `<label><select name="active">${option("true", "使用中")}${option("false", "停用")}</select></label>`
      : "") +
    '<p class="note">份數精確計算，百分比僅供顯示。修改不影響舊帳與原有欠款。</p>',
    async (data) => {
      await api("categories" + (c ? "/" + c.id : ""), c ? "PATCH" : "POST", {
        ...data,
        shares_a: Number(data.shares_a),
        shares_b: Number(data.shares_b),
        active: data.active !== "false",
      });
    },
  );
  if (!state.editable) return;
  const form = $<HTMLFormElement>("editor-form");
  if (c)
    (form.elements.namedItem("active") as HTMLSelectElement).value = c.active
      ? "true"
      : "false";
  const preview = () => {
    const data = Object.fromEntries(new FormData(form));
    const a = Number(data.shares_a),
      b = Number(data.shares_b),
      valid = isValidShares(a, b);
    $("fraction").textContent = valid
      ? `${name("A")} ${a}/${a + b} · ${name("B")} ${b}/${a + b}（顯示 ${Math.round((a * 100) / (a + b))}%／${100 - Math.round((a * 100) / (a + b))}%）`
      : "請填入非負整數，合計須大於 0。";
    $<HTMLButtonElement>("save").disabled = !valid;
  };
  form.oninput = preview;
  preview();
}
function editCurrency(c?: Currency) {
  if (!edit(
    c ? "調整匯率" : "新增幣別",
    (c ? "" : '<label>搜尋幣別<input id="currency-search" type="search" placeholder="例如：韓幣、歐元、EUR" autocomplete="off"></label><label>選擇幣別<select id="currency-choice" required></select></label><p class="note" id="currency-search-result" aria-live="polite"></p>') +
    field(
      "幣別代碼",
      "code",
      c?.code || "",
      "text",
      c ? "readonly" : 'pattern="[A-Za-z]{3}" maxlength="3" readonly autocomplete="off"',
    ) +
    field("名稱", "name", c?.name || "", "text", `maxlength="${limits.currencyName}"`) +
    field(
      "1 外幣可換多少台幣",
      "rate",
      c?.rate || "",
      "number",
      'min="0.000001" step="any"',
    ) +
    '<p class="note">只影響新帳目，舊帳使用當時匯率。清單提供代碼與名稱，不代表央行支援自動匯率；仍可手動填寫匯率。</p>',
    async (data) => {
      data.code = String(data.code).trim().toUpperCase();
      if (!c && state.currencies.some((currency) => currency.code === data.code))
        throw Error("此幣別已存在，請從幣別列表調整匯率。");
      await api("currencies", "POST", data);
    },
  )) return;
  if (c) return;
  const form = $<HTMLFormElement>("editor-form"),
    choice = $<HTMLSelectElement>("currency-choice"),
    search = $<HTMLInputElement>("currency-search"),
    code = form.elements.namedItem("code") as HTMLInputElement,
    label = form.elements.namedItem("name") as HTMLInputElement;
  const existing = state.currencies.map((currency) => currency.code);
  const selectCurrency = () => {
    const manual = choice.value === "other";
    const selected = currencyOptions.find(currency => currency.code === choice.value);
    code.readOnly = !manual;
    code.value = selected?.code || "";
    label.value = selected?.name || "";
    code.placeholder = manual ? "例如：CZK" : "選取幣別後自動帶入";
    label.placeholder = manual ? "輸入幣別名稱" : "選取幣別後自動帶入";
    if (manual) code.focus();
  };
  const filter = () => {
    const previous = choice.value;
    const matches = searchCurrencies(search.value, existing);
    choice.innerHTML = option("", "請選擇幣別") +
      matches.map(currency => option(currency.code, `${currency.code} · ${currency.name}`)).join("") +
      option("other", "其他幣別（手動輸入）");
    if (previous === "other" || matches.some(currency => currency.code === previous)) choice.value = previous;
    else if (previous) selectCurrency();
    $("currency-search-result").textContent = matches.length
      ? `找到 ${matches.length} 種尚未新增的幣別；找不到時可選「其他幣別」。`
      : "沒有符合的未新增幣別，可選「其他幣別」手動輸入。";
  };
  search.oninput = filter;
  choice.onchange = selectCurrency;
  filter();
}

export function setupSettings() {
  if (document.body.dataset.page === "settings") {
    $("add-category").onclick = () => editCategory();
    $("add-currency").onclick = () => editCurrency();
    $("refresh-rates").onclick = async () => {
      if (!guard()) return;
      const button = $<HTMLButtonElement>("refresh-rates");
      button.disabled = true;
      button.textContent = "抓取中…";
      $("rates-result").textContent = "正在取得中央銀行資料…";
      try {
        const result = await api<RatesResult>("currencies/refresh", "POST", {});
        await refresh(true);
        const stale = Date.now() - Date.parse(result.date) > 7 * 86400000;
        $("rates-result").textContent = `已更新：${result.updated.join("、") || "無"}；資料日期 ${result.date}。${result.skipped.length ? `未提供有效資料，保留原值：${result.skipped.join("、")}。` : ""}${stale ? "資料已超過 7 天，請確認是否適用，亦可手動調整。" : ""}`;
      } catch (error) {
        $("rates-result").textContent = error instanceof Error ? error.message : "抓取失敗，請重新整理確認匯率。";
      } finally {
        button.disabled = false;
        button.textContent = "自動抓取";
      }
    };
    $("edit-names").onclick = () =>
      edit(
        "兩人稱呼",
        field(name("A") + " 的稱呼", "name_a", name("A"), "text", `maxlength="${limits.participantName}"`) +
        field(name("B") + " 的稱呼", "name_b", name("B"), "text", `maxlength="${limits.participantName}"`),
        async (data) => {
          await api("settings", "PATCH", data);
        },
      );
    $("opening").onclick = () =>
      edit(
        "設定期初欠款",
        `<p class="note">只可在第一筆帳目前設定；有帳目後會拒絕變更，避免重複計算。</p><label>欠款方向<select name="direction">${option("-1", name("A") + " 欠 " + name("B"))}${option("1", name("B") + " 欠 " + name("A"))}</select></label>` +
        field("台幣金額", "amount", "0", "number", 'min="0" step="0.01"'),
        async (data) => {
          await api("opening", "POST", {
            opening_cents:
              Math.round(Number(data.amount) * 100) * Number(data.direction),
          });
        },
      );
  }

}
