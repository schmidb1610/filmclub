// Filmclub · Edge Function „tmdb-proxy"
//
// Einziger Weg des Browsers zu TMDB. Der TMDB-Token liegt als Supabase Secret
// (TMDB_READ_TOKEN) und verlässt diese Funktion nie.
//
// withSupabase({ auth: 'user' }) prüft vor allem anderen das Login-Token des Mitglieds
// (Signatur gegen den öffentlichen Schlüsselsatz des Projekts) und beantwortet die
// CORS-Vorabfrage des Browsers. Ohne gültiges Login läuft der Code unten gar nicht an.
// Zusätzlich prüft die Plattform das Token schon am Eingang (verify_jwt in config.jsonc).
//
// ctx.supabase ist an das Mitglied gebunden (Zeilenregeln gelten); den Admin-Client
// (ctx.supabaseAdmin) braucht diese Funktion nicht und benutzt ihn nicht.
import { withSupabase } from "npm:@supabase/server@1.9.2";
import { bearbeite } from "./logic.ts";

export default {
  fetch: withSupabase({ auth: "user" }, (req, ctx) =>
    bearbeite(req, {
      token: Deno.env.get("TMDB_READ_TOKEN"),
      abruf: (...args) => fetch(...args),
      ratenLimit: async (kosten) => {
        const { data, error } = await ctx.supabase.rpc("tmdb_rate_limit", { cost: kosten });
        if (error) throw new Error(error.message);
        return data === true;
      },
    })),
};
