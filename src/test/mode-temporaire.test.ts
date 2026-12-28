import { describe, expect, it } from "vitest";

import {
  ajouterActionTemporaire,
  DUREE_MODE_GRATUIT_MS,
  espaceTemporaireActif,
  type EspaceTemporaire,
} from "@/lib/mode-temporaire";

describe("durée des données temporaires", () => {
  it("démarre les 72 heures gratuites à la première action et ne les prolonge pas", () => {
    const debut = 1_000_000;
    const premier = ajouterActionTemporaire(null, "gratuit", { type: "presence", donnees: {} }, debut);
    const suivant = ajouterActionTemporaire(premier, "gratuit", { type: "notes", donnees: {} }, debut + 12 * 60 * 60 * 1000);
    expect(premier.expireLe).toBe(debut + DUREE_MODE_GRATUIT_MS);
    expect(suivant.expireLe).toBe(premier.expireLe);
    expect(espaceTemporaireActif(suivant, suivant.expireLe)).toBeNull();
  });

  it("conserve la file hors ligne d'un abonné au-delà d'une heure", () => {
    const debut = 2_000_000;
    const premier = ajouterActionTemporaire(null, "hors_ligne_abonne", { type: "presence", donnees: {} }, debut);
    const suivant = ajouterActionTemporaire(premier, "hors_ligne_abonne", { type: "notes", donnees: {} }, debut + 30 * 60 * 1000);
    expect(suivant.expireLe).toBe(Number.MAX_SAFE_INTEGER);
    expect(espaceTemporaireActif(suivant, debut + 24 * 60 * 60 * 1000)).toEqual(suivant);
  });

  it("redémarre une nouvelle période après l'expiration d'une ancienne", () => {
    const ancien: EspaceTemporaire = {
      version: 1, mode: "gratuit", commenceLe: 0, expireLe: 10, actions: [],
    };
    const debut = ajouterActionTemporaire(ancien, "gratuit", { type: "presence", donnees: {} }, 10);
    expect(debut.commenceLe).toBe(10);
    expect(debut.expireLe).toBe(10 + DUREE_MODE_GRATUIT_MS);
  });
});
