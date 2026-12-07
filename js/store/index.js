/* Picks the backend: Supabase when configured, otherwise the in-browser demo. */
import { CONFIG } from "../config.js";

const useSupabase = Boolean(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);
const mod = useSupabase ? await import("./supabase.js") : await import("./local.js");
export const store = mod.store;
