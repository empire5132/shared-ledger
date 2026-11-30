import type { AppState, Entry } from "../shared/types";
import { createRefreshController } from "./refresh";
import { $, state, activity, name, money, api, message, setData, setRefresh, setupDialogs } from "./shared";
import { selectors, setupHome } from "./home";
import { renderRecords, setupRecords } from "./records";
import { renderSettings, setupSettings } from "./settings";
const refresh = createRefreshController(loadState);
setRefresh(refresh);
async function loadState() {
  const [nextState, nextEntries] = await Promise.all([
    api<AppState>("state"), document.body.dataset.page === "settings" ? Promise.resolve([]) : api<Entry[]>("entries?days=30"),
  ]);
  setData(nextState, nextEntries);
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
    renderRecords();
  }
}

setupDialogs();
setupHome();
setupRecords();
setupSettings();
refresh().catch((e) => message("讀取失敗：" + (e as Error).message, true));
setInterval(() => {
  if (!document.hidden && !document.querySelector("dialog[open]") && !activity.busy)
    refresh().catch(() => {
      $("sync").textContent = "同步失敗；目前顯示上次成功資料";
    });
}, 10000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !activity.busy && !document.querySelector("dialog[open]"))
    refresh().catch((e) => message((e as Error).message, true));
});
