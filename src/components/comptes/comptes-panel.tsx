import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ } from "@/components/ks/champ";
import { Chip } from "@/components/ks/chip";
import { Button } from "@/components/ui/button";
import { comptesQueryOptions } from "@/lib/comptes-queries";
import { creerCompte, type Contexte } from "@/lib/comptes.functions";
import { ROLES_CUMULABLES } from "@/lib/permissions";
import { LIBELLE_ROLE, type Role } from "@/lib/roles";
import { normaliserTelephone } from "@/lib/telephone";

import { ChoixRoles } from "./choix-roles";
import { CompteActions, EtatCompte, type CompteCible } from "./compte-actions";

function NouveauCompte({ ouvert, onFermer }: { ouvert: boolean; onFermer: () => void }) {
  const queryClient = useQueryClient();
  const creer = useServerFn(creerCompte);
  const [nom, setNom] = useState("");
  const [telephone, setTelephone] = useState("");
  const [roles, setRoles] = useState<Role[]>(["prof"]);
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);

  function fermer() {
    setNom("");
    setTelephone("");
    setRoles(["prof"]);
    setMotDePasse("");
    setErreur(null);
    onFermer();
  }

  const mutation = useMutation({
    mutationFn: () => creer({ data: { nom, telephone, roles, motDePasse } }),
    onSuccess: async (resultat) => {
      if (!resultat.ok) return setErreur(resultat.erreur);
      toast.success("Compte créé.");
      await queryClient.invalidateQueries({ queryKey: comptesQueryOptions.queryKey });
      fermer();
    },
    onError: () => setErreur("Une erreur est survenue. Réessayez."),
  });

  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (nom.trim().length < 2) return setErreur("Indiquez le nom complet.");
    if (!normaliserTelephone(telephone)) return setErreur("Numéro de téléphone invalide.");
    if (!roles.length) return setErreur("Choisissez au moins un rôle.");
    if (motDePasse.length < 8) return setErreur("Le mot de passe provisoire doit compter au moins 8 caractères.");
    setErreur(null);
    mutation.mutate();
  }

  return (
    <BottomSheet
      ouvert={ouvert}
      onFermer={fermer}
      titre="Nouveau compte"
      description="La personne se connectera avec son numéro et ce mot de passe provisoire."
    >
      <form onSubmit={soumettre} className="flex flex-col gap-3" noValidate>
        <Champ label="Nom complet" value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" />
        <Champ
          label="Numéro de téléphone"
          type="tel"
          inputMode="tel"
          placeholder="081 234 5678"
          value={telephone}
          onChange={(e) => setTelephone(e.target.value)}
          autoComplete="off"
        />
        <ChoixRoles roles={roles} onChange={setRoles} avecParent />
        <Champ
          label="Mot de passe provisoire"
          type="text"
          autoComplete="off"
          aide="8 caractères au minimum. Il devra être changé à la première connexion."
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
        />
        {erreur && (
          <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
            {erreur}
          </p>
        )}
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Création…" : "Créer le compte"}
        </Button>
      </form>
    </BottomSheet>
  );
}

/** Onglet « Plus » du Préfet : école et comptes de l'école. */
export function ComptesPanel({ compte }: { compte: Contexte }) {
  const { data: comptes } = useSuspenseQuery(comptesQueryOptions);
  const [creation, setCreation] = useState(false);
  const [cible, setCible] = useState<CompteCible | null>(null);

  return (
    <>
      {compte.etablissement && (
        <Carte>
          <TitreSection className="mt-0">École</TitreSection>
          <b className="font-display text-lg leading-tight">{compte.etablissement.nom}</b>
          <p className="text-sm text-muted-foreground">
            {[compte.etablissement.ville, `Année ${compte.etablissement.anneeScolaire}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </Carte>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h1 className="truncate text-xl">Comptes de l'école</h1>
        <Button size="sm" onClick={() => setCreation(true)}>
          <Plus /> Nouveau compte
        </Button>
      </div>

      <Carte flush>
        {comptes.map((c) => {
          const contenu = (
            <>
              <span className="flex min-w-0 flex-1 flex-col gap-1 tab:grid tab:grid-cols-[minmax(0,1.1fr)_8.5rem_minmax(0,1.2fr)] tab:items-center tab:gap-3 lg:grid-cols-[minmax(0,1.2fr)_11rem_minmax(0,1fr)] lg:gap-4">
                <b className="truncate">
                  {c.nom}
                  {c.estMoi && <span className="font-normal text-muted-foreground"> (vous)</span>}
                </b>
                <span className="text-[12.5px] text-muted-foreground tabular-nums">
                  {c.telephone}
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {c.roles.map((r) => (
                    <Chip key={r} ton="info">
                      {LIBELLE_ROLE[r]}
                    </Chip>
                  ))}
                  <EtatCompte compte={c} />
                </span>
              </span>
              {!c.estMoi && c.role !== "dir" && (
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
            </>
          );
          const classe =
            "flex w-full items-center gap-2.5 border-b border-border px-3 py-2.5 text-left last:border-b-0 md:px-4 tab:min-h-13";
          return c.estMoi || c.role === "dir" ? (
            <div key={c.id} className={`${classe} tab:pr-[46px]`}>
              {contenu}
            </div>
          ) : (
            <button
              key={c.id}
              type="button"
              className={`${classe} hover:bg-muted focus-visible:bg-muted focus-visible:outline-hidden`}
              onClick={() =>
                setCible({
                  id: c.id,
                  nom: c.nom,
                  telephone: c.telephone,
                  libelleRole: c.roles.map((r) => LIBELLE_ROLE[r]).join(", "),
                  ...(ROLES_CUMULABLES.includes(c.role) ? { roles: c.roles } : {}),
                  actif: c.actif,
                  doitChangerMdp: c.doitChangerMdp,
                })
              }
            >
              {contenu}
            </button>
          );
        })}
      </Carte>

      <NouveauCompte ouvert={creation} onFermer={() => setCreation(false)} />
      <CompteActions
        compte={cible}
        cleListe={comptesQueryOptions.queryKey}
        onFermer={() => setCible(null)}
      />
    </>
  );
}
