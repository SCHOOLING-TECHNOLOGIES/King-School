import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, Plus, School } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Carte } from "@/components/ks/carte";
import { Champ } from "@/components/ks/champ";
import { Chip } from "@/components/ks/chip";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { ecolesQueryOptions } from "@/lib/comptes-queries";
import { creerEcole } from "@/lib/comptes.functions";
import { formaterTelephone, normaliserTelephone } from "@/lib/telephone";

import { CompteActions, EtatCompte, type CompteCible } from "./compte-actions";
import { ComptesMinisterePanel } from "./comptes-ministere-panel";

const VIDE = {
  nom: "",
  ville: "",
  anneeScolaire: "2026-2027",
  prefetNom: "",
  prefetTelephone: "",
  motDePasse: "",
};

function NouvelleEcole({ ouvert, onFermer }: { ouvert: boolean; onFermer: () => void }) {
  const queryClient = useQueryClient();
  const creer = useServerFn(creerEcole);
  const [f, setF] = useState(VIDE);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = (cle: keyof typeof VIDE) => ({
    value: f[cle],
    onChange: (e: { target: { value: string } }) => setF((p) => ({ ...p, [cle]: e.target.value })),
  });

  function fermer() {
    setF(VIDE);
    setErreur(null);
    onFermer();
  }

  const mutation = useMutation({
    mutationFn: () => creer({ data: f }),
    onSuccess: async (resultat) => {
      if (!resultat.ok) return setErreur(resultat.erreur);
      toast.success("École créée avec son Préfet.");
      await queryClient.invalidateQueries({ queryKey: ecolesQueryOptions.queryKey });
      fermer();
    },
    onError: () => setErreur("Une erreur est survenue. Réessayez."),
  });

  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (f.nom.trim().length < 2) return setErreur("Indiquez le nom de l'école.");
    if (f.anneeScolaire.trim().length < 4) return setErreur("Indiquez l'année scolaire.");
    if (f.prefetNom.trim().length < 2) return setErreur("Indiquez le nom du Préfet.");
    if (!normaliserTelephone(f.prefetTelephone)) return setErreur("Numéro de téléphone du Préfet invalide.");
    if (f.motDePasse.length < 8) return setErreur("Le mot de passe provisoire doit compter au moins 8 caractères.");
    setErreur(null);
    mutation.mutate();
  }

  return (
    <BottomSheet
      ouvert={ouvert}
      onFermer={fermer}
      titre="Nouvelle école"
      description="L'école est créée avec le compte de son Préfet, qui créera ensuite les autres comptes."
    >
      <form onSubmit={soumettre} className="flex flex-col gap-3" noValidate>
        <Champ label="Nom de l'école" autoComplete="off" {...champ("nom")} />
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Ville" autoComplete="off" {...champ("ville")} />
          <Champ label="Année scolaire" autoComplete="off" {...champ("anneeScolaire")} />
        </div>
        <Champ label="Nom du Préfet" autoComplete="off" {...champ("prefetNom")} />
        <Champ
          label="Téléphone du Préfet"
          type="tel"
          inputMode="tel"
          placeholder="081 234 5678"
          autoComplete="off"
          {...champ("prefetTelephone")}
        />
        <Champ
          label="Mot de passe provisoire du Préfet"
          type="text"
          autoComplete="off"
          aide="8 caractères au minimum. Il devra être changé à la première connexion."
          {...champ("motDePasse")}
        />
        {erreur && (
          <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
            {erreur}
          </p>
        )}
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Création…" : "Créer l'école"}
        </Button>
      </form>
    </BottomSheet>
  );
}

/** Onglet « Écoles » de la Plateforme. */
export function EcolesPanel() {
  const { data: ecoles } = useSuspenseQuery(ecolesQueryOptions);
  const [creation, setCreation] = useState(false);
  const [cible, setCible] = useState<CompteCible | null>(null);

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h1 className="truncate text-xl">Écoles</h1>
        <Button size="sm" onClick={() => setCreation(true)}>
          <Plus /> Nouvelle école
        </Button>
      </div>

      {ecoles.length === 0 && (
        <EtatVide icone={<School />} titre="Aucune école">
          Créez la première école et son Préfet.
        </EtatVide>
      )}

      {ecoles.map((ecole) => (
        <Carte key={ecole.id} flush>
          <div className="flex flex-col gap-1 border-b border-border bg-muted px-3 py-2.5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
              <h2 className="text-base leading-tight">{ecole.nom}</h2>
              <Chip ton={ecole.actif ? "ok" : "bad"}>{ecole.actif ? "Active" : "Désactivée"}</Chip>
            </div>
            <p className="text-[12.5px] text-muted-foreground">
              {[ecole.ville, `Année ${ecole.anneeScolaire}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          {ecole.prefets.length === 0 && (
            <p className="px-3 py-2.5 text-sm text-muted-foreground">Aucun Préfet pour cette école.</p>
          )}
          {ecole.prefets.map((p) => (
            <button
              key={p.id}
              type="button"
              className="flex w-full items-center gap-2.5 border-b border-border px-3 py-2.5 text-left last:border-b-0 hover:bg-muted focus-visible:bg-muted focus-visible:outline-hidden"
              onClick={() => setCible({ ...p, libelleRole: "Préfet" })}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <b className="truncate">{p.nom}</b>
                <span className="text-[12.5px] text-muted-foreground tabular-nums">
                  {formaterTelephone(p.telephone)}
                </span>
                <span className="flex flex-wrap gap-1.5">
                  <Chip ton="info">Préfet</Chip>
                  <EtatCompte compte={p} />
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          ))}
        </Carte>
      ))}

      {import.meta.env.VITE_KS_MINISTRY_ACCOUNTS === "true" ? <ComptesMinisterePanel /> : (
        <Carte>
          <h2 className="text-base">Comptes Ministère</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Prêts à être activés après le déploiement du rôle et des politiques Supabase dédiés.
          </p>
        </Carte>
      )}
      <NouvelleEcole ouvert={creation} onFermer={() => setCreation(false)} />
      <CompteActions compte={cible} cleListe={ecolesQueryOptions.queryKey} onFermer={() => setCible(null)} />
    </>
  );
}
