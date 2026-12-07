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

  minAge: 14,              // minimum age to sign up (Spain: 14)
  minVotesToShowAverage: 3 // a rating category shows its average from this many votes
};
