export interface Settings {
  id: number; name_a: string; name_b: string; opening_cents: number; opening_at: string;
}
export interface Category {
  id: number; name: string; shares_a: number; shares_b: number; active: number;
  name_mode: "custom" | "participant_a_full" | "participant_b_full";
}
export interface Currency {
  code: string; name: string; rate: string; active: number;
  rate_source: "manual" | "cbc" | null; rate_date: string | null; rate_fetched_at: string | null;
}
export interface Entry {
  id: string; request_id: string; payer: "A" | "B"; amount: string; currency: string; rate: string;
  category_id: number; category_name: string; shares_a: number; shares_b: number;
  total_cents: number; a_cents: number; b_cents: number; impact_cents: number;
  memo: string; created_at: string; updated_at: string; deleted_at: string | null; version: number;
}
export interface AppState {
  settings: Settings; categories: Category[]; currencies: Currency[]; cents: number; editable: boolean;
}
export interface RatesResult { updated: string[]; skipped: string[]; date: string; fetched_at: string; }
