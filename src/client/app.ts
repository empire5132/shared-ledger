import { currencyOptions, searchCurrencies } from "./currencies";
export {};
type Row = Record<string, any>;
let state: Row,
  entries: Row[] = [];
let editorSave: ((data: Row) => Promise<void>) | null = null;
let pendingEntryId = crypto.randomUUID();
let busy = false;
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const money = (cents: number) =>
  (cents / 100).toLocaleString("zh-TW", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const name = (who: string) =>
  who === "A"
    ? state?.settings?.name_a || "Alice"
    : state?.settings?.name_b || "Bob";
const escape = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const option = (value: string, label: string) =>
  `<option value="${escape(value)}">${escape(label)}</option>`;
function message(text: string, error = false) {
  $("message").textContent = text;
  $("message").className = "notice" + (error ? " error" : "");
  $("message").hidden = false;
}
async function api(path: string, method = "GET", data?: Row) {
  const r = await fetch("/api/" + path, {
    method,
    headers: method === "GET" ? {} : { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "操作失敗");
  return result;
}
function guard() {
  if (state?.editable) return true;
  $<HTMLDialogElement>("unlock-dialog").showModal();
  return false;
}
function date(value: string) {
  return new Date(value).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    hour12: false,
  });
}
function field(
  label: string,
  key: string,
  value: unknown = "",
  type = "text",
  extra = "",
) {
  return `<label>${escape(label)}<input name="${key}" type="${type}" value="${escape(value)}" ${extra} required></label>`;
}
function edit(
  title: string,
  fields: string,
  save: (data: Row) => Promise<void>,
) {
  if (!guard()) return;
  $<HTMLFormElement>("editor-form").oninput = null;
  $<HTMLButtonElement>("save").disabled = false;
  $("editor-title").textContent = title;
  $("editor-fields").innerHTML = fields;
  $("editor-error").hidden = true;
  editorSave = save;
  $<HTMLDialogElement>("editor").showModal();
}
function selectors() {
  const form = $<HTMLFormElement>("entry-form");
  if (form) {
    for (const [id, items] of [
      [
        "payer",
        [
          ["A", name("A")],
          ["B", name("B")],
        ],
      ],
      [
        "currency",
        state.currencies
          .filter((c: Row) => c.active)
          .map((c: Row) => [c.code, `${c.code} · ${c.name}`]),
      ],
      [
        "category",
        state.categories
          .filter((c: Row) => c.active)
          .map((c: Row) => [String(c.id), c.name]),
      ],
    ] as [string, string[][]][]) {
      const el = $<HTMLSelectElement>(id),
        old = el.value;
      el.innerHTML = items.map(([v, l]) => option(v, l)).join("");
      if (items.some(([v]) => v === old)) el.value = old;
    }
    estimate();
  }
}
async function refresh() {
  state = await api("state");
  $("unlock").textContent = state.editable ? "鎖定編輯" : "解鎖編輯";
  $("status").textContent = state.editable ? "已解鎖編輯" : "公開檢視模式";
  if ($("balance"))
    $("balance").textContent =
      state.cents === 0
        ? "目前已結清"
        : `${name(state.cents < 0 ? "A" : "B")} 尚欠 ${name(state.cents < 0 ? "B" : "A")} NT$ ${money(Math.abs(state.cents))}`;
  $("sync").textContent = "最近同步 " + new Date().toLocaleTimeString("zh-TW");
  selectors();
  if (document.body.dataset.page === "settings") renderSettings();
  else {
    entries = await api("entries?days=30");
    renderRecords();
  }
}
function rowHtml(e: Row) {
  const percent = Math.round((e.shares_a * 100) / (e.shares_a + e.shares_b));
  return `<div class="row-main"><strong>${escape(e.memo || e.category_name)}</strong><small>${escape(date(e.created_at))} · ${escape(name(e.payer))} 付款<br>${escape(e.category_name)} · ${escape(name("A"))} ${percent}% / ${escape(name("B"))} ${100 - percent}%${e.currency !== "TWD" ? `<br>${escape(e.currency)} ${escape(e.amount)} · 當時匯率 ${escape(e.rate)}` : ""}</small></div><div class="price">NT$ ${money(e.total_cents)}<small>${escape(name("A"))} ${money(e.a_cents)} · ${escape(name("B"))} ${money(e.b_cents)}</small></div>`;
}
function renderRecords() {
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
        await refresh();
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
function editEntry(e: Row) {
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
      .filter((c: Row) => c.active || c.id === e.category_id)
      .map((c: Row) =>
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
      .filter((c: Row) => c.active || c.code === e.currency)
      .map((c: Row) => option(c.code, c.code))
      .join("")}</select></label>` +
    field("備註", "memo", e.memo, "text", 'maxlength="500"') +
    `<p class="note">建立於 ${escape(date(e.created_at))}。未更換分類／幣別時，沿用當時份數與匯率。</p>`;
  edit("修改帳目", fields, async (data) => {
    await api("entries/" + e.id, "PATCH", { ...data, version: e.version });
  });
  if (state.editable) {
    const f = $<HTMLFormElement>("editor-form");
    for (const key of ["payer", "category_id", "currency"])
      (f.elements.namedItem(key) as HTMLSelectElement).value = String(e[key]);
    (f.elements.namedItem("memo") as HTMLInputElement).required = false;
  }
}
function renderSettings() {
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
    row.innerHTML = `<div class="row-main"><strong>${escape(c.code)} · ${escape(c.name)}</strong><small>1 ${escape(c.code)} ＝ NT$ ${escape(c.rate)}</small><small>${c.rate_source === "cbc" ? `中央銀行 · 資料日期 ${escape(c.rate_date)} · 抓取於 ${escape(date(c.rate_fetched_at))}${Date.now() - Date.parse(c.rate_date) > 7 * 86400000 ? " · 資料已超過 7 天，請確認是否適用" : ""}` : c.code === "TWD" ? "固定匯率" : "手動／預設匯率"}</small></div>`;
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
function editCategory(c?: Row) {
  edit(
    c ? "編輯分類" : "新增分類",
    field("分類名稱", "name", c?.name || "", "text", 'maxlength="40"') +
      '<div class="form-row">' +
      field(
        name("A") + " 負擔份數",
        "shares_a",
        c?.shares_a ?? 1,
        "number",
        'min="0" max="1000000" step="1"',
      ) +
      field(
        name("B") + " 負擔份數",
        "shares_b",
        c?.shares_b ?? 1,
        "number",
        'min="0" max="1000000" step="1"',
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
      valid =
        Number.isSafeInteger(a) &&
        Number.isSafeInteger(b) &&
        a >= 0 &&
        b >= 0 &&
        a + b > 0 &&
        a + b <= 1000000;
    $("fraction").textContent = valid
      ? `${name("A")} ${a}/${a + b} · ${name("B")} ${b}/${a + b}（顯示 ${Math.round((a * 100) / (a + b))}%／${100 - Math.round((a * 100) / (a + b))}%）`
      : "請填入非負整數，合計須大於 0。";
    $<HTMLButtonElement>("save").disabled = !valid;
  };
  form.oninput = preview;
  preview();
}
function editCurrency(c?: Row) {
  if (!guard()) return;
  edit(
    c ? "調整匯率" : "新增幣別",
    (c ? "" : '<label>搜尋幣別<input id="currency-search" type="search" placeholder="例如：韓幣、歐元、EUR" autocomplete="off"></label><label>選擇幣別<select id="currency-choice" required></select></label><p class="note" id="currency-search-result" aria-live="polite"></p>') +
    field(
      "幣別代碼",
      "code",
      c?.code || "",
      "text",
      c ? "readonly" : 'pattern="[A-Za-z]{3}" maxlength="3" readonly autocomplete="off"',
    ) +
      field("名稱", "name", c?.name || "") +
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
      if (!c && state.currencies.some((currency: Row) => currency.code === data.code))
        throw Error("此幣別已存在，請從幣別列表調整匯率。");
      await api("currencies", "POST", data);
    },
  );
  if (c) return;
  const form = $<HTMLFormElement>("editor-form"),
    choice = $<HTMLSelectElement>("currency-choice"),
    search = $<HTMLInputElement>("currency-search"),
    code = form.elements.namedItem("code") as HTMLInputElement,
    label = form.elements.namedItem("name") as HTMLInputElement;
  const existing = state.currencies.map((currency: Row) => currency.code);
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

async function estimate() {
  const form = $<HTMLFormElement>("entry-form");
  if (!form || !state) return;
  const data = Object.fromEntries(new FormData(form));
  const c = state.categories.find((c: Row) => c.id === Number(data.category_id)),
    r = state.currencies.find((c: Row) => c.code === data.currency);
  if (!c || !r || !data.amount) {
    $("estimate").textContent = "輸入金額後預覽；儲存時以伺服器精確計算為準。";
    return;
  }
  const total = Number(data.amount) * Number(r.rate);
  $("estimate").textContent =
    `約 NT$ ${total.toFixed(2)}；${name("A")} ${c.shares_a}/${c.shares_a + c.shares_b}，${name("B")} ${c.shares_b}/${c.shares_a + c.shares_b}。正式金額由後端精確計算。`;
}
document
  .querySelectorAll("[data-close]")
  .forEach((b) =>
    b.addEventListener("click", () => b.closest("dialog")!.close()),
  );
$("unlock").onclick = async () => {
  if (!state?.editable) {
    guard();
    return;
  }
  try {
    await api("logout", "POST", {});
    await refresh();
    message("已鎖定這台裝置。");
  } catch (e) {
    message((e as Error).message, true);
  }
};
$<HTMLFormElement>("unlock-form").onsubmit = async (event) => {
  event.preventDefault();
  try {
    await api("session", "POST", {
      password: $<HTMLInputElement>("password").value,
      remember: $<HTMLInputElement>("remember").checked,
    });
    $<HTMLInputElement>("password").value = "";
    $<HTMLDialogElement>("unlock-dialog").close();
    await refresh();
    message("已解鎖，可繼續編輯。");
  } catch (e) {
    $("unlock-error").textContent = (e as Error).message;
    $("unlock-error").hidden = false;
  }
};
$<HTMLFormElement>("editor-form").onsubmit = async (event) => {
  event.preventDefault();
  if (busy || !editorSave) return;
  busy = true;
  $<HTMLButtonElement>("save").disabled = true;
  try {
    await editorSave(
      Object.fromEntries(new FormData(event.currentTarget as HTMLFormElement)),
    );
    $<HTMLDialogElement>("editor").close();
    await refresh();
    message("已儲存。");
  } catch (e) {
    $("editor-error").textContent = (e as Error).message;
    $("editor-error").hidden = false;
  } finally {
    busy = false;
    $<HTMLButtonElement>("save").disabled = false;
  }
};
const form = $<HTMLFormElement>("entry-form");
if (form) {
  form.oninput = () => {
    pendingEntryId = crypto.randomUUID();
    estimate();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!guard() || busy) return;
    busy = true;
    try {
      await api("entries", "POST", {
        ...Object.fromEntries(new FormData(form)),
        request_id: pendingEntryId,
      });
      pendingEntryId = crypto.randomUUID();
      form.reset();
      await refresh();
      message("已新增記帳，欠款已更新。");
    } catch (e) {
      message((e as Error).message, true);
    } finally {
      busy = false;
    }
  };
}
if (document.body.dataset.page === "records") {
  ["payer-filter", "category-filter", "search"].forEach((id) =>
    $(id).addEventListener("input", renderRecords),
  );
}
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
      const result = await api("currencies/refresh", "POST", {});
      await refresh();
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
      field(name("A") + " 的稱呼", "name_a", name("A")) +
        field(name("B") + " 的稱呼", "name_b", name("B")),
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
refresh().catch((e) => message("讀取失敗：" + (e as Error).message, true));
setInterval(() => {
  if (!document.hidden && !document.querySelector("dialog[open]") && !busy)
    refresh().catch(() => {
      $("sync").textContent = "同步失敗；目前顯示上次成功資料";
    });
}, 10000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !busy && !document.querySelector("dialog[open]"))
    refresh().catch((e) => message((e as Error).message, true));
});
