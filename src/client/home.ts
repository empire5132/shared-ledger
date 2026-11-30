import { $, state, activity, name, option, message, api, guard, refresh } from "./shared";
export function selectors() {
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
          .filter((c) => c.active)
          .map((c) => [c.code, `${c.code} · ${c.name}`]),
      ],
      [
        "category",
        state.categories
          .filter((c) => c.active)
          .map((c) => [String(c.id), c.name]),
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

function estimate() {
  const form = $<HTMLFormElement>("entry-form");
  if (!form || !state) return;
  const data = Object.fromEntries(new FormData(form));
  const c = state.categories.find((c) => c.id === Number(data.category_id)),
    r = state.currencies.find((c) => c.code === data.currency);
  if (!c || !r || !data.amount) {
    $("estimate").textContent = "輸入金額後預覽；儲存時以伺服器精確計算為準。";
    return;
  }
  const total = Number(data.amount) * Number(r.rate);
  $("estimate").textContent =
    `約 NT$ ${total.toFixed(2)}；${name("A")} ${c.shares_a}/${c.shares_a + c.shares_b}，${name("B")} ${c.shares_b}/${c.shares_a + c.shares_b}。正式金額由後端精確計算。`;
}

export function setupHome() {
  let pendingEntryId = crypto.randomUUID();
  const form = $<HTMLFormElement>("entry-form");
  if (form) {
    form.oninput = () => {
      pendingEntryId = crypto.randomUUID();
      estimate();
    };
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (!guard() || activity.busy) return;
      activity.busy = true;
      try {
        await api("entries", "POST", {
          ...Object.fromEntries(new FormData(form)),
          request_id: pendingEntryId,
        });
        pendingEntryId = crypto.randomUUID();
        form.reset();
        await refresh(true);
        message("已新增記帳，欠款已更新。");
      } catch (e) {
        message((e as Error).message, true);
      } finally {
        activity.busy = false;
      }
    };
  }

}
