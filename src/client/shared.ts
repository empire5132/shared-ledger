import { limits } from "../shared/limits";
import type { AppState, Entry } from "../shared/types";
type FormValues = Record<string, FormDataEntryValue>;
export let state: AppState;
export let entries: Entry[] = [];
export const activity = { busy: false };
export function setData(nextState: AppState, nextEntries: Entry[]) { state = nextState; entries = nextEntries; }
let refreshAction: (afterWrite?: boolean) => Promise<void>;
export function setRefresh(action: typeof refreshAction) { refreshAction = action; }
export const refresh = (afterWrite = false) => refreshAction(afterWrite);
let editorSave: ((data: FormValues) => Promise<void>) | null = null;

export const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export const money = (cents: number) =>
  (cents / 100).toLocaleString("zh-TW", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const name = (who: string) =>
  who === "A"
    ? state?.settings?.name_a || "Alice"
    : state?.settings?.name_b || "Bob";
export const escape = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
      c
      ]!,
  );
export const option = (value: string | number, label: string) =>
  `<option value="${escape(value)}">${escape(label)}</option>`;
export function message(text: string, error = false) {
  $("message").textContent = text;
  $("message").className = "notice" + (error ? " error" : "");
  $("message").hidden = false;
}
export async function api<T = unknown>(path: string, method = "GET", data?: object): Promise<T> {
  const r = await fetch("/api/" + path, {
    method,
    headers: method === "GET" ? {} : { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result: unknown = await r.json();
  if (!r.ok) {
    const error = result && typeof result === "object" && "error" in result ? result.error : null;
    throw Error(typeof error === "string" ? error : "操作失敗");
  }
  return result as T;
}
export function guard() {
  if (state?.editable) return true;
  $<HTMLDialogElement>("unlock-dialog").showModal();
  return false;
}
export function date(value: string) {
  return new Date(value).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    hour12: false,
  });
}
export function field(
  label: string,
  key: string,
  value: unknown = "",
  type = "text",
  extra = `maxlength="${limits.defaultText}"`,
) {
  return `<label>${escape(label)}<input name="${key}" type="${type}" value="${escape(value)}" ${extra} required></label>`;
}
export function edit(
  title: string,
  fields: string,
  save: (data: FormValues) => Promise<void>,
) {
  if (!guard()) return false;
  $<HTMLFormElement>("editor-form").oninput = null;
  $<HTMLButtonElement>("save").disabled = false;
  $("editor-title").textContent = title;
  $("editor-fields").innerHTML = fields;
  $("editor-error").hidden = true;
  editorSave = save;
  $<HTMLDialogElement>("editor").showModal();
  return true;
}

export function setupDialogs() {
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
      await refresh(true);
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
      await refresh(true);
      message("已解鎖，可繼續編輯。");
    } catch (e) {
      $("unlock-error").textContent = (e as Error).message;
      $("unlock-error").hidden = false;
    }
  };
  $<HTMLFormElement>("editor-form").onsubmit = async (event) => {
    event.preventDefault();
    if (activity.busy || !editorSave) return;
    activity.busy = true;
    $<HTMLButtonElement>("save").disabled = true;
    try {
      await editorSave(
        Object.fromEntries(new FormData(event.currentTarget as HTMLFormElement)),
      );
      $<HTMLDialogElement>("editor").close();
      await refresh(true);
      message("已儲存。");
    } catch (e) {
      $("editor-error").textContent = (e as Error).message;
      $("editor-error").hidden = false;
    } finally {
      activity.busy = false;
      $<HTMLButtonElement>("save").disabled = false;
    }
  };

}
