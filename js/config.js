/*
 * App settings. Leave supabaseUrl empty to run in DEMO MODE
 * (everything is saved only in this browser, no real accounts).
 *
 * Ajustes. Deja supabaseUrl vacío para usar el MODO DEMO
 * (todo se guarda solo en este navegador, sin cuentas reales).
 */
export const CONFIG = {
  appName: "Snowlog",                 // TODO: final name / nombre definitivo
  contactEmail: "hello@example.com",  // TODO

  // Supabase → Project Settings → API. The anon key is public by design;
  // privacy is enforced by the Row Level Security rules in supabase/schema.sql.
  supabaseUrl: "",
  supabaseAnonKey: "",

  // Automatic photo search in "My closet": name of the Supabase Edge Function
  // (supabase/functions/gear-image-search). Leave "" to only offer the Google Images link.
  imageSearchFunction: "gear-image-search",

  minAge: 14,              // minimum age to sign up (Spain: 14)
  minVotesToShowAverage: 3 // a rating category shows its average from this many votes
};
