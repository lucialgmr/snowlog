/*
 * "My closet" categories. CLOSED list: adding one = this file + the check in
 * gear_items.category (supabase/schema.sql) + i18n keys gear.cat.<key>.
 * slot = where it goes on the mannequin (null = only listed, not drawn).
 */
export const GEAR_CATEGORIES = [
  { key: "coat", slot: "outer" },
  { key: "shell", slot: "outer" },
  { key: "sweater", slot: "mid" },
  { key: "pants", slot: "legs" },
  { key: "ski_suit", slot: "suit" },
  { key: "race_suit", slot: "suit" },
  { key: "boots", slot: "feet" },
  { key: "skis", slot: "skis" },
  { key: "poles", slot: "poles" },
  { key: "goggles", slot: "eyes" },
  { key: "helmet", slot: "head" },
  { key: "neck", slot: "neck" },
  { key: "gloves", slot: "hands" },
  { key: "backpack", slot: "back" },
  { key: "other", slot: null }
];
export const GEAR_KEYS = GEAR_CATEGORIES.map(c => c.key);

/** Mannequin slots, top to bottom (order of the selectors) */
export const SLOTS = ["head", "eyes", "neck", "outer", "mid", "suit", "legs", "hands", "back", "feet", "skis", "poles"];

export function slotOf(category) {
  return GEAR_CATEGORIES.find(c => c.key === category)?.slot || null;
}
export function categoriesOfSlot(slot) {
  return GEAR_CATEGORIES.filter(c => c.slot === slot).map(c => c.key);
}

/** Default colour per category when the user gives none */
export const DEFAULT_COLOR = {
  coat: "#1f3b73", shell: "#d6452f", sweater: "#7c8ba1", pants: "#22262e", ski_suit: "#2a7de1",
  race_suit: "#e11d48", boots: "#2b2f36", skis: "#f5b70a", poles: "#9aa3ad", goggles: "#f59e0b",
  helmet: "#f4f4f5", neck: "#0f766e", gloves: "#111827", backpack: "#4b5563", other: "#64748b"
};
