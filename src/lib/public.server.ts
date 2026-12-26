// Protection des fonctions accessibles sans compte : jamais importé par un composant.
import { getRequest } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { ErreurMetier, supabaseAdmin } from "./comptes.server";

const db = supabaseAdmin as unknown as SupabaseClient<any>;

export async function empreinte(texte: string): Promise<string> {
  const octets = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return [...new Uint8Array(octets)].map((o) => o.toString(16).padStart(2, "0")).join("");
}

/** Adresse du visiteur sous forme d'empreinte : elle n'est jamais conservée en clair. */
async function visiteur(): Promise<string> {
  const h = getRequest().headers;
  const ip = h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "inconnu";
  return (await empreinte(`kin-school:${ip}`)).slice(0, 32);
}

/** Refuse au-delà de `max` essais par visiteur. Le seuil tient compte des connexions partagées. */
export async function limiter(action: string, max: number, minutes: number, cle?: string): Promise<void> {
  const { data, error } = await db.rpc("compter_tentative", {
    _cle: `${action}:${cle ?? (await visiteur())}`, _max: max, _minutes: minutes,
  });
  if (error) throw error;
  if (!data) throw new ErreurMetier(`Trop d'essais. Réessayez dans ${minutes} minutes.`);
}
