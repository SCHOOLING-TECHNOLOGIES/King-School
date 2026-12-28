import { describe, expect, it } from "vitest";

import { chargerActeur } from "@/lib/comptes.server";

type Ligne = Record<string, unknown> | null;

/**
 * Base simulée telle qu'elle existe depuis la migration phase5_private_rls_helpers :
 * has_role n'est plus exposée par l'API, et une école désactivée n'est plus lisible.
 */
function baseSimulee(tables: Record<string, Ligne>, erreurs: Record<string, unknown> = {}) {
  const client = {
    from: (table: string) => {
      const requete = {
        select: () => requete,
        eq: () => requete,
        maybeSingle: async () => ({ data: tables[table] ?? null, error: erreurs[table] ?? null }),
      };
      return requete;
    },
    rpc: async () => ({ data: null, error: { code: "PGRST202", message: "Fonction introuvable" } }),
  };
  return client as unknown as Parameters<typeof chargerActeur>[0];
}

const prefet = { role: "dir", etablissement_id: "ecole-a" };

describe("Accès d'un compte connecté", () => {
  it("accepte un compte actif dans une école active", async () => {
    const base = baseSimulee({
      user_roles: prefet,
      profiles: { nom: "Préfet A", actif: true },
      etablissements: { id: "ecole-a", actif: true },
    });
    await expect(chargerActeur(base, "u1")).resolves.toMatchObject({ role: "dir", etablissementId: "ecole-a" });
  });

  it("accepte la Plateforme, qui n'a pas d'école", async () => {
    const base = baseSimulee({
      user_roles: { role: "plateforme", etablissement_id: null },
      profiles: { nom: "Plateforme", actif: true },
    });
    await expect(chargerActeur(base, "u1")).resolves.toMatchObject({ role: "plateforme", etablissementId: null });
  });

  it("refuse un compte désactivé", async () => {
    const base = baseSimulee({
      user_roles: prefet,
      profiles: { nom: "Préfet A", actif: false },
      etablissements: { id: "ecole-a", actif: true },
    });
    await expect(chargerActeur(base, "u1")).rejects.toThrow("n'a plus accès");
  });

  it("refuse un compte dont l'école est désactivée ou illisible", async () => {
    const profiles = { nom: "Préfet A", actif: true };
    await expect(chargerActeur(baseSimulee({ user_roles: prefet, profiles }), "u1")).rejects.toThrow("n'a plus accès");
    await expect(
      chargerActeur(baseSimulee({ user_roles: prefet, profiles, etablissements: { id: "ecole-a", actif: false } }), "u1"),
    ).rejects.toThrow("n'a plus accès");
  });

  it("refuse un rôle d'école sans école", async () => {
    const base = baseSimulee({
      user_roles: { role: "dir", etablissement_id: null },
      profiles: { nom: "Préfet A", actif: true },
    });
    await expect(chargerActeur(base, "u1")).rejects.toThrow("n'a plus accès");
  });

  it("ne confond pas une panne de la base avec un compte désactivé", async () => {
    const panne = new Error("base indisponible");
    const base = baseSimulee(
      { user_roles: prefet, profiles: { nom: "Préfet A", actif: true } },
      { etablissements: panne },
    );
    await expect(chargerActeur(base, "u1")).rejects.toBe(panne);
  });
});
