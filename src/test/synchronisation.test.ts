import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { effacerCacheHorsLigne, garderCacheHorsLigne, restaurerCacheHorsLigne } from "@/lib/cache-hors-ligne";
import { compterSaisiesExpirees, DUREE_HORS_LIGNE_MS, enregistrerActionTemporaire, lireEspaceTemporaire, modifierActionTemporaire } from "@/lib/mode-temporaire";
import { saisiesEnAttente, synchroniserSaisies, type ServeurSync } from "@/lib/synchronisation";

const U = "compte-1";
const ok = { ok: true as const };
const serveur = (surcharge: Partial<ServeurSync> = {}): ServeurSync => ({
  creerEleve: vi.fn(async () => ok),
  enregistrerNotes: vi.fn(async () => ok),
  creerAppel: vi.fn(async () => ({ ok: true as const, id: "appel-1" })),
  listerAppels: vi.fn(async () => []),
  enregistrerPresences: vi.fn(async () => ok),
  ...surcharge,
});
const garder = (type: string, donnees: unknown, role = "prof") => enregistrerActionTemporaire(U, "hors_ligne_abonne", type, donnees, role);
const appel = (sessionId: string, finalisee = true) => ({ sessionId, classeId: "c", date: "2026-12-24", periode: "Matin", finalisee, presences: [] });
const file = () => lireEspaceTemporaire(U)?.actions ?? [];

beforeEach(() => window.localStorage.clear());

describe("Synchronisation des saisies hors ligne", () => {
  it("envoie puis vide la file", async () => {
    garder("notes", { evaluationId: "e", notes: [] });
    garder("presence", appel("local:1"));
    const s = serveur();
    expect(await synchroniserSaisies(U, "prof", s)).toEqual({ envoyees: 2, refusees: 0 });
    expect(s.enregistrerPresences).toHaveBeenCalledWith({ sessionId: "appel-1", presences: [] });
    expect(file()).toEqual([]);
  });

  it("n'envoie jamais la saisie d'un autre rôle du même compte", async () => {
    garder("notes", { evaluationId: "e", notes: [] }, "prof");
    const s = serveur();
    await synchroniserSaisies(U, "surv", s);
    expect(s.enregistrerNotes).not.toHaveBeenCalled();
    expect(file()).toHaveLength(1);
  });

  it("n'envoie que la dernière version d'une saisie, et pas un appel inachevé", async () => {
    garder("notes", { evaluationId: "e", notes: [{ eleveId: "x", valeur: 5 }] });
    garder("notes", { evaluationId: "e", notes: [{ eleveId: "x", valeur: 9 }] });
    garder("presence", appel("local:2", false));
    const s = serveur();
    await synchroniserSaisies(U, "prof", s);
    expect(s.enregistrerNotes).toHaveBeenCalledTimes(1);
    expect(s.enregistrerNotes).toHaveBeenCalledWith({ evaluationId: "e", notes: [{ eleveId: "x", valeur: 9 }] });
    expect(file().map((a) => a.type)).toEqual(["presence"]);
  });

  it("conserve un refus avec son motif sans bloquer les suivantes", async () => {
    garder("notes", { evaluationId: "e", notes: [] });
    garder("presence", appel("s"));
    const s = serveur({ enregistrerNotes: vi.fn(async () => ({ ok: false as const, erreur: "Trimestre publié" })) });
    expect(await synchroniserSaisies(U, "prof", s)).toEqual({ envoyees: 1, refusees: 1 });
    expect(file()[0]?.refus).toBe("Trimestre publié");
    await synchroniserSaisies(U, "prof", s);
    expect(s.enregistrerNotes).toHaveBeenCalledTimes(1);
  });

  it("garde tout quand le réseau tombe", async () => {
    garder("notes", { evaluationId: "e", notes: [] });
    garder("presence", appel("s"));
    const s = serveur({ enregistrerNotes: vi.fn(async () => { throw new TypeError("Failed to fetch"); }) });
    expect(await synchroniserSaisies(U, "prof", s)).toEqual({ envoyees: 0, refusees: 0 });
    expect(file()).toHaveLength(2);
    expect(s.enregistrerPresences).not.toHaveBeenCalled();
  });

  it("reconnaît une inscription déjà faite, mais signale un vrai homonyme", async () => {
    const doublon = serveur({ creerEleve: vi.fn(async () => ({ ok: false as const, erreur: "Doublon probable : …" })) });
    garder("eleve", { nom: "A", prenom: "B" }, "dir");
    expect((await synchroniserSaisies(U, "dir", doublon)).refusees).toBe(1);
    const id = file()[0]!.id;
    modifierActionTemporaire(U, id, { refus: undefined, essayee: true });
    expect((await synchroniserSaisies(U, "dir", doublon)).envoyees).toBe(1);
  });

  it("conserve les saisies hors ligne après une heure et ignore les brouillons gratuits", () => {
    enregistrerActionTemporaire(U, "hors_ligne_abonne", "notes", {}, "prof", 1000);
    expect(compterSaisiesExpirees(U, 1000 + DUREE_HORS_LIGNE_MS - 1)).toBe(0);
    expect(compterSaisiesExpirees(U, 1000 + DUREE_HORS_LIGNE_MS + 1)).toBe(0);
    expect(lireEspaceTemporaire(U, 1000 + DUREE_HORS_LIGNE_MS + 1)?.actions).toHaveLength(1);
    window.localStorage.clear();
    const gratuit = enregistrerActionTemporaire(U, "gratuit", "notes", {}, "prof");
    expect(saisiesEnAttente(gratuit, "prof")).toEqual([]);
  });
});

describe("Copie locale pour rouvrir sans réseau", () => {
  const compte = { statut: "actif", userId: U, role: "prof" };
  async function remplir(mode: string) {
    vi.useFakeTimers();
    const q = new QueryClient();
    const arreter = garderCacheHorsLigne(q);
    q.setQueryData(["contexte", U], compte);
    q.setQueryData(["mode-acces-produit"], { mode });
    q.setQueryData(["scolarite", "eleves"], [{ nom: "Mbala" }]);
    q.setQueryData(["finances"], { secret: true });
    await vi.advanceTimersByTimeAsync(2000);
    arreter();
    vi.useRealTimers();
  }

  it("restaure les écrans utiles pendant une heure, jamais les finances", async () => {
    await remplir("abonne");
    const q = new QueryClient();
    expect(restaurerCacheHorsLigne(q)).toMatchObject({ role: "prof" });
    expect(q.getQueryData(["scolarite", "eleves"])).toEqual([{ nom: "Mbala" }]);
    expect(q.getQueryData(["finances"])).toBeUndefined();
    expect(restaurerCacheHorsLigne(new QueryClient(), Date.now() + DUREE_HORS_LIGNE_MS + 5000)).toBeNull();
    expect(window.localStorage.getItem("kin-school:hors-ligne")).toBeNull();
  });

  it("ne garde rien en mode gratuit ni après la déconnexion", async () => {
    await remplir("gratuit");
    expect(restaurerCacheHorsLigne(new QueryClient())).toBeNull();
    await remplir("abonne");
    effacerCacheHorsLigne();
    expect(restaurerCacheHorsLigne(new QueryClient())).toBeNull();
  });
});
