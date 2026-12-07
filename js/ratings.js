/*
 * The standard, closed list of rating categories (1–5).
 * Keep it short. If you add one, also add the column in supabase/schema.sql
 * (table reviews + view resort_rating_summary).
 */
export const RATING_GROUPS = {
  general: { en: "General", es: "General" },
  sport:   { en: "Sport", es: "Deporte" },
  level:   { en: "Level", es: "Nivel" },
  terrain: { en: "Terrain", es: "Terreno" },
  company: { en: "Who with", es: "Con quién" }
};

export const RATING_CATEGORIES = [
  { key: "overall",   group: "general", required: true, en: "Overall",           es: "General" },
  { key: "ski",       group: "sport",   en: "Skiing",             es: "Esquí" },
  { key: "snowboard", group: "sport",   en: "Snowboarding",       es: "Snowboard" },
  { key: "beginners", group: "level",   en: "Beginners",          es: "Principiantes" },
  { key: "experts",   group: "level",   en: "Experts",            es: "Expertos" },
  { key: "freeride",  group: "terrain", en: "Freeride (powder)",  es: "Freeride (polvo)" },
  { key: "park",      group: "terrain", en: "Park & jumps",       es: "Snowpark y saltos" },
  { key: "race",      group: "terrain", en: "Race courses",       es: "Trazados de competición" },
  { key: "families",  group: "company", en: "Families",           es: "Familias" },
  { key: "friends",   group: "company", en: "Friends",            es: "Amigos" },
  { key: "solo",      group: "company", en: "Solo",               es: "Solo" }
];

export const SCALE = {
  en: ["", "Poor", "Fair", "Good", "Very good", "Among the best"],
  es: ["", "Malo", "Flojo", "Correcto", "Muy bueno", "De lo mejor"]
};
