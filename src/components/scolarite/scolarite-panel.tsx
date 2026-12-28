import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, FolderOpen, GraduationCap, Download, Plus, Search, Users } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { ChampsDossier } from "@/components/inscriptions/champs-dossier";
import { ChoixPhoto } from "@/components/inscriptions/photo-eleve";
import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { DossierClasse } from "@/components/scolarite/dossier-classe";
import { DossierEleve } from "@/components/scolarite/dossier-eleve";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useEnLigne } from "@/hooks/use-en-ligne";
import { comptesQueryOptions } from "@/lib/comptes-queries";
import { DOMAINES } from "@/lib/bulletin-rdc";
import { type Contexte } from "@/lib/comptes.functions";
import { useEspaceTemporaire } from "@/hooks/use-espace-temporaire";
import { creerCodeResultats } from "@/lib/inscriptions.functions";
import { detailsSchema, type Details } from "@/lib/dossier";
import { telechargerCsv } from "@/lib/export-csv";
import { enregistrerActionTemporaire } from "@/lib/mode-temporaire";
import { obtenirModeAccesProduit } from "@/lib/saas.functions";
import {
  creerClasse,
  creerEleve,
  creerMatiere,
  changerClasseEleve,
  definirArchiveClasse,
  definirArchiveEleve,
  listerClasses,
  listerEleves,
  listerMatieres,
  listerParentsDisponibles,
  modifierEleve,
  type ClasseListe,
  type EleveListe,
} from "@/lib/scolarite.functions";

const niveaux = [
  "Maternelle",
  "1re Primaire",
  "2e Primaire",
  "3e Primaire",
  "4e Primaire",
  "5e Primaire",
  "6e Primaire",
  "7e CTEB",
  "8e CTEB",
  "1re Humanités",
  "2e Humanités",
  "3e Humanités",
  "4e Humanités",
] as const;

function NouveauClasse({ ouvert, onFermer }: { ouvert: boolean; onFermer: () => void }) {
  const queryClient = useQueryClient();
  const creer = useServerFn(creerClasse);
  const [niveau, setNiveau] = useState<(typeof niveaux)[number]>("1re Primaire");
  const [section, setSection] = useState("A");
  const [frais, setFrais] = useState("0");
  const [erreur, setErreur] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: () => creer({ data: { niveau, section, fraisUsd: Number(frais) } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Classe créée.");
      await queryClient.invalidateQueries({ queryKey: ["scolarite", "classes"] });
      onFermer();
    },
    onError: () => setErreur("Le module n'est pas encore installé sur la base. La migration locale doit être appliquée.") ,
  });
  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (!section.trim()) return setErreur("Indiquez une section.");
    const valeur = Number(frais);
    if (!Number.isFinite(valeur) || valeur < 0) return setErreur("Les frais doivent être un montant positif ou nul.");
    setErreur(null);
    mutation.mutate();
  }
  return (
    <BottomSheet ouvert={ouvert} onFermer={onFermer} titre="Créer une classe" description="Classe de l'année scolaire active.">
      <form className="flex flex-col gap-3" onSubmit={soumettre} noValidate>
        <ChampListe label="Niveau" value={niveau} onChange={(e) => setNiveau(e.target.value as (typeof niveaux)[number])}>
          {niveaux.map((x) => <option key={x}>{x}</option>)}
        </ChampListe>
        <Champ label="Section" value={section} maxLength={8} onChange={(e) => setSection(e.target.value.toUpperCase())} />
        <Champ label="Frais scolaires de référence (USD)" type="number" min="0" step="0.01" value={frais} onChange={(e) => setFrais(e.target.value)} aide="Le montant pourra être ajusté au niveau de l'élève." />
        {erreur && <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">{erreur}</p>}
        <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Création…" : "Créer la classe"}</Button>
      </form>
    </BottomSheet>
  );
}

function NouvelEleve({
  ouvert,
  onFermer,
  classes,
  userId,
  role,
  modeAcces,
}: {
  ouvert: boolean;
  onFermer: () => void;
  classes: ClasseListe[];
  userId: string;
  modeAcces: "gratuit" | "abonne" | undefined;
  role: Contexte["role"];
}) {
  const queryClient = useQueryClient();
  const creer = useServerFn(creerEleve);
  const enLigne = useEnLigne();
  const { data: parents = [] } = useQuery({
    queryKey: ["scolarite", "parents"],
    queryFn: () => listerParentsDisponibles(),
    enabled: ouvert,
  });
  const [nom, setNom] = useState("");
  const [postnom, setPostnom] = useState("");
  const [prenom, setPrenom] = useState("");
  const [classeId, setClasseId] = useState("");
  const [dateNaissance, setDateNaissance] = useState("");
  const [sexe, setSexe] = useState("");
  const [adresse, setAdresse] = useState("");
  const [parentsIds, setParentsIds] = useState<string[]>([]);
  const [details, setDetails] = useState<Details>({ nationalite: "Congolaise" });
  const [photo, setPhoto] = useState<string | null>(null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: async () => {
      const data = {
      nom, postnom, prenom, classeId, dateNaissance: dateNaissance || null,
      sexe: sexe ? (sexe as "F" | "M") : null, adresse, parents: parentsIds, details, photo,
      };
      if (modeAcces === "gratuit") {
        if (!enLigne) throw new Error("Le mode gratuit ne permet pas les actions hors ligne.");
        const espace = enregistrerActionTemporaire(userId, "gratuit", "eleve", data, role);
        if (!espace) throw new Error("Le navigateur ne peut pas conserver le brouillon temporaire.");
        return { mode: "temporaire" as const };
      }
      if (modeAcces !== "abonne") throw new Error("Vérification de l'abonnement en cours.");
      if (!enLigne) {
        const espace = enregistrerActionTemporaire(userId, "hors_ligne_abonne", "eleve", data, role);
        if (!espace) throw new Error("Le navigateur ne peut pas conserver l'action hors ligne.");
        return { mode: "hors_ligne" as const };
      }
      return { mode: "serveur" as const, resultat: await creer({ data }) };
    },
    onSuccess: async (action) => {
      // La photo ou la santé d'un élève ne doit pas rester dans le formulaire du suivant.
      const vider = () => {
        for (const f of [setNom, setPostnom, setPrenom, setDateNaissance, setSexe, setAdresse]) f("");
        setParentsIds([]);
        setDetails({ nationalite: "Congolaise" });
        setPhoto(null);
        setErreurs({});
      };
      if (action.mode === "temporaire" || action.mode === "hors_ligne") {
        toast.warning(action.mode === "temporaire"
          ? "Inscription gardée sur cet appareil, non synchronisée; effacement sous 72 heures."
          : "Inscription en attente; elle reste conservée jusqu'à la synchronisation.");
        vider();
        onFermer();
        return;
      }
      const r = action.resultat;
      if (!r.ok) return setErreur(r.erreur);
      toast.success(`Élève inscrit · ${r.matricule}`);
      if (!r.rangee) toast.warning("La fiche n'a pas été rangée. Ouvrez le dossier de la classe pour la créer.");
      vider();
      await queryClient.invalidateQueries({ queryKey: ["scolarite"] });
      onFermer();
    },
    onError: (e) => setErreur(e instanceof Error ? e.message : "L'inscription n'a pas abouti."),
  });
  function basculerParent(id: string, actif: boolean) {
    setParentsIds((actuels) => actif ? [...actuels, id] : actuels.filter((x) => x !== id));
  }
  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (nom.trim().length < 2 || prenom.trim().length < 2) return setErreur("Indiquez le nom et le prénom de l'élève.");
    if (!classeId) return setErreur("Choisissez une classe.");
    if (dateNaissance && !/^\d{4}-\d{2}-\d{2}$/.test(dateNaissance)) return setErreur("La date de naissance est invalide.");
    const verifies = detailsSchema.safeParse(details);
    setErreurs(verifies.success ? {} : Object.fromEntries(verifies.error.issues.map((i) => [String(i.path[0]), i.message])));
    if (!verifies.success) return setErreur("Corrigez les informations signalées en rouge.");
    setErreur(null);
    mutation.mutate();
  }
  return (
    <BottomSheet ouvert={ouvert} onFermer={onFermer} titre="Inscrire un élève" description="Le matricule sera créé automatiquement.">
      <form className="flex flex-col gap-3" onSubmit={soumettre} noValidate>
        <ChoixPhoto photo={photo} onChange={setPhoto} />
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Nom" autoComplete="off" value={nom} onChange={(e) => setNom(e.target.value)} />
          <Champ label="Prénom" autoComplete="off" value={prenom} onChange={(e) => setPrenom(e.target.value)} />
        </div>
        <Champ label="Postnom (facultatif)" autoComplete="off" value={postnom} onChange={(e) => setPostnom(e.target.value)} />
        <ChampListe label="Classe" value={classeId} onChange={(e) => setClasseId(e.target.value)}>
          <option value="">Choisir une classe</option>
          {classes.filter((c) => !c.archivee).map((c) => <option key={c.id} value={c.id}>{c.niveau} {c.section}</option>)}
        </ChampListe>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Date de naissance" type="date" value={dateNaissance} onChange={(e) => setDateNaissance(e.target.value)} />
          <ChampListe label="Sexe" value={sexe} onChange={(e) => setSexe(e.target.value)}>
            <option value="">Non indiqué</option><option value="F">Féminin</option><option value="M">Masculin</option>
          </ChampListe>
        </div>
        <Champ label="Adresse (facultatif)" autoComplete="street-address" value={adresse} onChange={(e) => setAdresse(e.target.value)} />
        {parents.length > 0 && (
          <fieldset className="flex flex-col gap-2 rounded-[12px] border border-border p-3">
            <legend className="px-1 text-[13px] font-semibold text-muted-foreground">Parent(s) ayant déjà un compte</legend>
            {parents.map((parent) => (
              <label key={parent.id} className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={parentsIds.includes(parent.id)} onCheckedChange={(v) => basculerParent(parent.id, v === true)} />
                <span>{parent.nom}</span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="flex flex-col gap-5 border-t border-border pt-4"><ChampsDossier valeurs={details} erreurs={erreurs} onChange={setDetails} /></div>
        {erreur && <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">{erreur}</p>}
        <Button type="submit" disabled={mutation.isPending || classes.every((c) => c.archivee)}>{mutation.isPending ? "Inscription…" : "Inscrire l'élève"}</Button>
      </form>
    </BottomSheet>
  );
}

function AffichageErreur({ reessayer }: { reessayer: () => void }) {
  return <EtatVide icone={<BookOpen />} titre="Données indisponibles"><p>La migration locale de la phase 2 doit être appliquée à la base Supabase avant d'utiliser ce module.</p><Button variant="outline" size="sm" onClick={reessayer}>Réessayer</Button></EtatVide>;
}

function GestionMatieres({ classe, onFermer }: { classe: ClasseListe | null; onFermer: () => void }) {
  const queryClient = useQueryClient();
  const creer = useServerFn(creerMatiere);
  const queryKey = ["scolarite", "matieres", classe?.id];
  const matieres = useQuery({
    queryKey,
    queryFn: () => listerMatieres({ data: { classeId: classe!.id } }),
    enabled: Boolean(classe),
  });
  const { data: comptes = [] } = useQuery({ ...comptesQueryOptions, enabled: Boolean(classe) });
  const professeurs = comptes.filter((c) => c.roles.includes("prof") && c.actif);
  const [nom, setNom] = useState("");
  const [coefficient, setCoefficient] = useState("1");
  const [professeurId, setProfesseurId] = useState("");
  const [domaine, setDomaine] = useState<"" | (typeof DOMAINES)[number]>("");
  const [erreur, setErreur] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: () => creer({ data: { classeId: classe!.id, nom, coefficient: Number(coefficient), professeurId: professeurId || null, domaine } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Matière ajoutée.");
      setNom("");
      setCoefficient("1");
      setProfesseurId("");
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: () => setErreur("La matière n'a pas pu être ajoutée."),
  });
  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (nom.trim().length < 2) return setErreur("Indiquez le nom de la matière.");
    if (!Number.isFinite(Number(coefficient)) || Number(coefficient) <= 0) return setErreur("Le coefficient doit être supérieur à zéro.");
    setErreur(null);
    mutation.mutate();
  }
  return (
    <BottomSheet ouvert={Boolean(classe)} onFermer={onFermer} titre={`Matières · ${classe?.niveau ?? ""} ${classe?.section ?? ""}`} description="Ajoutez les matières, coefficients et professeurs de cette classe.">
      {matieres.isPending ? <p className="py-3 text-sm text-muted-foreground">Chargement…</p> : matieres.isError ? <p role="alert" className="text-sm text-bad">Impossible de charger les matières.</p> : matieres.data?.length ? (
        <Carte flush>
          {matieres.data.map((matiere) => <div key={matiere.id} className="flex items-center justify-between gap-3 border-b border-border px-3 py-2.5 last:border-b-0">
            <span className="min-w-0"><b className="block truncate text-sm">{matiere.nom}</b><span className="text-xs text-muted-foreground">Enseignant : {matiere.professeurNom ?? "À attribuer"}</span></span>
            <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-xs">Coef. {matiere.coefficient}</span>
          </div>)}
        </Carte>
      ) : <p className="rounded-[12px] bg-muted p-3 text-sm text-muted-foreground">Aucune matière pour l'instant. Vous pourrez les ajouter progressivement.</p>}
      <form className="flex flex-col gap-3 border-t border-border pt-3" onSubmit={soumettre} noValidate>
        <TitreSection className="mt-0">Ajouter une matière</TitreSection>
        <Champ label="Nom de la matière" value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" />
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Coefficient" type="number" min="0.01" step="0.01" value={coefficient} onChange={(e) => setCoefficient(e.target.value)} />
          <ChampListe label="Professeur" value={professeurId} onChange={(e) => setProfesseurId(e.target.value)}>
            <option value="">À attribuer</option>
            {professeurs.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
          </ChampListe>
        </div>
        <ChampListe label="Domaine dans le bulletin" value={domaine} onChange={(e) => setDomaine(e.target.value as typeof domaine)}>
          <option value="">Non précisé</option>
          {DOMAINES.map((d) => <option key={d} value={d}>{d}</option>)}
        </ChampListe>
        {erreur && <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">{erreur}</p>}
        <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Ajout…" : "Ajouter"}</Button>
      </form>
    </BottomSheet>
  );
}

function GestionEleve({ compte, eleve, classes, onFermer }: {
  compte: Contexte;
  eleve: EleveListe | null;
  classes: ClasseListe[];
  onFermer: () => void;
}) {
  const queryClient = useQueryClient();
  const changer = useServerFn(changerClasseEleve);
  const definirArchive = useServerFn(definirArchiveEleve);
  const modifier = useServerFn(modifierEleve);
  const [nouvelleClasse, setNouvelleClasse] = useState("");
  const [motif, setMotif] = useState("");
  const [nom, setNom] = useState("");
  const [postnom, setPostnom] = useState("");
  const [prenom, setPrenom] = useState("");
  const [dateNaissance, setDateNaissance] = useState("");
  const [sexe, setSexe] = useState("");
  const [adresse, setAdresse] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    setCode(null);
    setNom(eleve?.nom ?? "");
    setPostnom(eleve?.postnom ?? "");
    setPrenom(eleve?.prenom ?? "");
    setDateNaissance(eleve?.dateNaissance ?? "");
    setSexe(eleve?.sexe ?? "");
    setAdresse(eleve?.adresse ?? "");
    setErreur(null);
  }, [eleve?.id]);
  const invalider = () => queryClient.invalidateQueries({ queryKey: ["scolarite"] });
  const signaler = (rangee: boolean) => { if (!rangee) toast.warning("La fiche PDF n'a pas été mise à jour dans le dossier de la classe."); };
  const mutationClasse = useMutation({
    mutationFn: () => changer({ data: { eleveId: eleve!.id, nouvelleClasseId: nouvelleClasse, motif } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Changement de classe enregistré.");
      signaler(r.rangee);
      setErreur(null);
      setMotif("");
      setNouvelleClasse("");
      await invalider();
    },
    onError: () => setErreur("Le changement de classe n'a pas abouti."),
  });
  const mutationArchive = useMutation({
    mutationFn: () => definirArchive({ data: { eleveId: eleve!.id, archive: !eleve!.archive } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success(eleve?.archive ? "Élève réactivé." : "Élève archivé.");
      setErreur(null);
      await invalider();
      onFermer();
    },
    onError: () => setErreur("La mise à jour n'a pas abouti."),
  });
  const mutationCode = useMutation({
    mutationFn: () => creerCodeResultats({ data: { eleveId: eleve!.id } }),
    onSuccess: (r) => {
      if (!r.ok) return setErreur(r.erreur);
      setErreur(null);
      setCode(r.code);
      toast.success("Nouveau code de résultats créé.");
    },
    onError: () => setErreur("Le code n'a pas été créé."),
  });
  const mutationFiche = useMutation({
    mutationFn: () => modifier({ data: {
      eleveId: eleve!.id, nom, postnom, prenom, dateNaissance: dateNaissance || null,
      sexe: sexe ? (sexe as "F" | "M") : null, adresse,
    } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Fiche mise à jour.");
      signaler(r.rangee);
      setErreur(null);
      await invalider();
      onFermer();
    },
    onError: () => setErreur("La fiche n'a pas été mise à jour."),
  });
  return (
    <BottomSheet ouvert={Boolean(eleve)} onFermer={onFermer} titre="Fiche élève" description="Consultez les informations et gérez la classe ou l'archivage.">
      {eleve && <>
        <Carte>
          <b>{[eleve.nom, eleve.postnom, eleve.prenom].filter(Boolean).join(" ")}</b>
          <span className="text-sm text-muted-foreground">{eleve.matricule} · {eleve.classe}</span>
          {eleve.parents.map((p) => <span key={p.id} className="text-sm text-muted-foreground">{p.lien} : {p.nom}</span>)}
          <div className="flex flex-wrap gap-2">
            {!eleve.archive && compte.role !== "admin" && <Button size="sm" variant="outline" disabled={mutationCode.isPending} onClick={() => mutationCode.mutate()}>Nouveau code de résultats</Button>}
          </div>
          {code && <p className="rounded-[10px] bg-info-soft px-3 py-2 text-sm">Code de résultats : <b className="tabular-nums">{code}</b>. Remettez-le à la famille : il ne sera plus affiché. L'ancien code ne fonctionne plus.</p>}
        </Carte>
        <DossierEleve key={eleve.id} eleveId={eleve.id} archive={eleve.archive} code={code} />
        {eleve.historique.length > 0 && <Carte>
          <TitreSection className="mt-0">Historique des changements de classe</TitreSection>
          {eleve.historique.map((m, index) => <div key={`${m.date}-${index}`} className="border-t border-border pt-2 text-sm">
            <b>{m.ancienneClasse} → {m.nouvelleClasse}</b>
            <p className="text-xs text-muted-foreground">{new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(m.date))}{m.motif ? ` · ${m.motif}` : ""}</p>
          </div>)}
        </Carte>}
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (nom.trim().length < 2 || prenom.trim().length < 2) return setErreur("Indiquez le nom et le prénom."); mutationFiche.mutate(); }}>
          <TitreSection className="mt-0">Informations de l'élève</TitreSection>
          <div className="grid grid-cols-2 gap-2">
            <Champ label="Nom" value={nom} onChange={(e) => setNom(e.target.value)} />
            <Champ label="Prénom" value={prenom} onChange={(e) => setPrenom(e.target.value)} />
          </div>
          <Champ label="Postnom" value={postnom} onChange={(e) => setPostnom(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <Champ label="Date de naissance" type="date" value={dateNaissance} onChange={(e) => setDateNaissance(e.target.value)} />
            <ChampListe label="Sexe" value={sexe} onChange={(e) => setSexe(e.target.value)}>
              <option value="">Non indiqué</option><option value="F">Féminin</option><option value="M">Masculin</option>
            </ChampListe>
          </div>
          <Champ label="Adresse" value={adresse} onChange={(e) => setAdresse(e.target.value)} />
          <Button type="submit" variant="outline" disabled={mutationFiche.isPending || eleve.archive}>{mutationFiche.isPending ? "Enregistrement…" : "Enregistrer la fiche"}</Button>
        </form>
        {!eleve.archive && <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (!nouvelleClasse) return setErreur("Choisissez une classe."); mutationClasse.mutate(); }}>
          <TitreSection className="mt-0">Changer de classe</TitreSection>
          <ChampListe label="Nouvelle classe" value={nouvelleClasse} onChange={(e) => setNouvelleClasse(e.target.value)}>
            <option value="">Choisir une classe</option>
            {classes.filter((c) => !c.archivee && c.id !== eleve.classeId).map((c) => <option key={c.id} value={c.id}>{c.niveau} {c.section}</option>)}
          </ChampListe>
          <Champ label="Motif (facultatif)" value={motif} maxLength={240} onChange={(e) => setMotif(e.target.value)} />
          <Button type="submit" variant="outline" disabled={mutationClasse.isPending || !nouvelleClasse}>{mutationClasse.isPending ? "Enregistrement…" : "Enregistrer le changement"}</Button>
        </form>}
        {eleve.archive && <p className="rounded-[12px] bg-muted p-3 text-sm text-muted-foreground">Cet élève est archivé et ne figure plus dans les effectifs actifs.</p>}
        {erreur && <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">{erreur}</p>}
        <Button variant={eleve.archive ? "outline" : "destructive"} disabled={mutationArchive.isPending} onClick={() => mutationArchive.mutate()}>
          {mutationArchive.isPending ? "Mise à jour…" : eleve.archive ? "Réactiver l'élève" : "Archiver l'élève"}
        </Button>
      </>}
    </BottomSheet>
  );
}

export function ScolaritePanel({ compte, onglet }: { compte: Contexte; onglet: "eleves" | "classes" }) {
  const queryClient = useQueryClient();
  const prefet = compte.role === "dir";
  const peutInscrire = prefet || compte.role === "direction" || compte.role === "admin";
  const peutGererFiche = peutInscrire;
  const [creationClasse, setCreationClasse] = useState(false);
  const [creationEleve, setCreationEleve] = useState(false);
  const [classeMatieres, setClasseMatieres] = useState<ClasseListe | null>(null);
  const [classeDossier, setClasseDossier] = useState<ClasseListe | null>(null);
  const [eleveSelectionne, setEleveSelectionne] = useState<EleveListe | null>(null);
  const [recherche, setRecherche] = useState("");
  const [modeAcces, setModeAcces] = useState<"gratuit" | "abonne" | undefined>(undefined);
  const espaceTemporaire = useEspaceTemporaire(compte.userId);
  const modeQuery = useQuery({ queryKey: ["mode-acces-produit"], queryFn: () => obtenirModeAccesProduit() });
  useEffect(() => { setModeAcces(modeQuery.data?.mode); }, [modeQuery.data?.mode]);
  const [filtreClasse, setFiltreClasse] = useState("toutes");
  const [inclureArchives, setInclureArchives] = useState(false);
  const archiverClasse = useServerFn(definirArchiveClasse);
  const classesQuery = useQuery({ queryKey: ["scolarite", "classes"], queryFn: () => listerClasses() });
  const elevesQuery = useQuery({ queryKey: ["scolarite", "eleves"], queryFn: () => listerEleves() });
  const classes = classesQuery.data ?? [];
  const elevesServeur = elevesQuery.data ?? [];
  const elevesTemporaires = (espaceTemporaire?.actions ?? [])
    .filter((action) => action.type === "eleve" && (!action.role || action.role === compte.role))
    .flatMap((action): EleveListe[] => {
      const d = action.donnees as { nom?: string; postnom?: string; prenom?: string; classeId?: string; dateNaissance?: string | null; sexe?: "F" | "M" | null; adresse?: string; parents?: string[] };
      const classe = classesQuery.data?.find((item) => item.id === d.classeId);
      if (!d.nom || !d.prenom || !classe) return [];
      return [{ id: `temp-${action.id}`, matricule: "BROUILLON", nom: d.nom, postnom: d.postnom ?? "", prenom: d.prenom,
        dateNaissance: d.dateNaissance ?? null, sexe: d.sexe ?? null, adresse: d.adresse ?? "", classeId: classe.id,
        classe: `${classe.niveau} ${classe.section}`, archive: false, parents: (d.parents ?? []).map((id) => ({ id, nom: "Parent lié", lien: "Parent" })), historique: [] }];
    });
  const identifiantsTemporaires = new Set(elevesTemporaires.map((eleve) => eleve.id));
  const eleves = [...elevesServeur, ...elevesTemporaires];
  const mutationClasseArchive = useMutation({
    mutationFn: (valeurs: { classeId: string; archivee: boolean }) => archiverClasse({ data: valeurs }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success("État de la classe mis à jour.");
      await queryClient.invalidateQueries({ queryKey: ["scolarite", "classes"] });
    },
    onError: () => toast.error("La classe n'a pas pu être mise à jour."),
  });
  const elevesVisibles = useMemo(() => eleves.filter((e) => {
    const q = recherche.trim().toLocaleLowerCase("fr");
    const correspondRecherche = !q || `${e.nom} ${e.postnom} ${e.prenom} ${e.matricule} ${e.classe}`.toLocaleLowerCase("fr").includes(q);
    return correspondRecherche && (inclureArchives || !e.archive) && (filtreClasse === "toutes" || e.classeId === filtreClasse);
  }), [eleves, filtreClasse, inclureArchives, recherche]);
  function exporter() {
    const lignes = elevesVisibles.filter((e) => !identifiantsTemporaires.has(e.id));
    telechargerCsv("eleves", ["Matricule", "Nom", "Postnom", "Prénom", "Sexe", "Date de naissance", "Classe", "État"],
      lignes.map((e) => [e.matricule, e.nom, e.postnom, e.prenom, e.sexe, e.dateNaissance, e.classe, e.archive ? "Archivé" : "Actif"]));
    toast.success(`Liste de ${lignes.length} élève${lignes.length > 1 ? "s" : ""} préparée.`);
  }
  const enErreur = classesQuery.isError || (onglet === "eleves" && elevesQuery.isError);

  if (enErreur) return <AffichageErreur reessayer={() => { void classesQuery.refetch(); void elevesQuery.refetch(); }} />;

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div>
          <h1 className="text-xl">{onglet === "classes" ? "Classes" : "Élèves"}</h1>
          <p className="text-xs text-muted-foreground">{compte.etablissement?.anneeScolaire ?? "Année scolaire"}</p>
        </div>
        <div className="flex gap-2">
          {onglet === "eleves" && peutInscrire && elevesServeur.length > 0 && <Button size="sm" variant="outline" aria-label="Exporter la liste des élèves" onClick={exporter}>
            <Download /> <span className="hidden sm:inline">Exporter</span>
          </Button>}
          {(onglet === "classes" ? prefet : peutInscrire) && <Button size="sm" onClick={() => onglet === "classes" ? setCreationClasse(true) : setCreationEleve(true)}>
            <Plus /> {onglet === "classes" ? "Créer" : "Inscrire"}
          </Button>}
        </div>
      </div>

      {onglet === "classes" ? (
        <>
          <Carte>
            <TitreSection className="mt-0">Organisation</TitreSection>
            <p className="text-sm text-muted-foreground">Les classes sont créées par le Préfet. Les autres rôles les consultent.</p>
          </Carte>
          {classesQuery.isPending ? <p className="py-8 text-center text-sm text-muted-foreground">Chargement des classes…</p> : classes.length ? (
            <div className="flex flex-col gap-2 md:grid md:grid-cols-2 md:gap-3 xl:grid-cols-3">
              {classes.map((classe) => <Carte key={classe.id} className={classe.archivee ? "opacity-60" : ""}>
                <div className="flex items-start justify-between gap-2">
                  <div><p className="font-semibold">{classe.niveau} · Section {classe.section}</p><p className="text-xs text-muted-foreground">Année {classe.anneeScolaire}</p></div>
                  {classe.archivee && <span className="rounded-full bg-muted px-2 py-1 text-xs">Archivée</span>}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {modeAcces === "abonne" && <span className="inline-flex items-center gap-1"><Users className="size-3.5" />{classe.nombreEleves} élève{classe.nombreEleves === 1 ? "" : "s"}</span>}
                  {["dir", "caisse"].includes(compte.role ?? "") && <span>Frais de référence : {new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD" }).format(classe.fraisUsd)}</span>}
                </div>
                {peutInscrire && <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" className="mt-1 self-start" onClick={() => setClasseDossier(classe)}><FolderOpen /> Dossier de la classe</Button>
                  {prefet && <><Button variant="outline" size="sm" className="mt-1 self-start" onClick={() => setClasseMatieres(classe)}><BookOpen /> Matières et enseignants</Button>
                  <Button variant="ghost" size="sm" className="mt-1 self-start" disabled={mutationClasseArchive.isPending} onClick={() => mutationClasseArchive.mutate({ classeId: classe.id, archivee: !classe.archivee })}>
                    {classe.archivee ? "Réactiver" : "Archiver"}
                  </Button></>}
                </div>}
              </Carte>)}
            </div>
          ) : <EtatVide icone={<BookOpen />} titre="Aucune classe"><p>Créez les premières classes pour commencer les inscriptions.</p></EtatVide>}
        </>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 md:grid-cols-[minmax(0,1fr)_12rem] md:gap-3">
            <Champ label="Rechercher" aria-label="Rechercher un élève" placeholder="Nom ou matricule" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
            <ChampListe label="Classe" className="max-w-36 md:max-w-none" value={filtreClasse} onChange={(e) => setFiltreClasse(e.target.value)}>
              <option value="toutes">Toutes</option>
              {classes.filter((c) => !c.archivee).map((c) => <option key={c.id} value={c.id}>{c.niveau} {c.section}</option>)}
            </ChampListe>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Checkbox checked={inclureArchives} onCheckedChange={(v) => setInclureArchives(v === true)} />
            Inclure les élèves archivés
          </label>
          {elevesQuery.isPending ? <p className="py-8 text-center text-sm text-muted-foreground">Chargement des élèves…</p> : elevesVisibles.length ? (
            <Carte flush>
              {elevesVisibles.map((eleve) => <LigneEleve key={eleve.id} eleve={eleve} administrable={peutGererFiche && !identifiantsTemporaires.has(eleve.id)} temporaire={identifiantsTemporaires.has(eleve.id)} onClick={() => setEleveSelectionne(eleve)} />)}
            </Carte>
          ) : <EtatVide icone={<GraduationCap />} titre={recherche ? "Aucun résultat" : "Aucun élève"}><p>{recherche ? "Essayez un autre nom ou matricule." : "Les élèves inscrits apparaîtront ici."}</p></EtatVide>}
        </>
      )}
      {prefet && <NouveauClasse ouvert={creationClasse} onFermer={() => setCreationClasse(false)} />}
      {peutInscrire && <NouvelEleve ouvert={creationEleve} onFermer={() => setCreationEleve(false)} classes={classes} userId={compte.userId} modeAcces={modeAcces} role={compte.role} />}
      {peutInscrire && <DossierClasse classe={classeDossier} bulletinsVisibles={compte.role !== "admin"} onFermer={() => setClasseDossier(null)} />}
      {prefet && <GestionMatieres classe={classeMatieres} onFermer={() => setClasseMatieres(null)} />}
      {peutGererFiche && <GestionEleve compte={compte} eleve={eleveSelectionne} classes={classes} onFermer={() => setEleveSelectionne(null)} />}
    </>
  );
}

function LigneEleve({ eleve, administrable, temporaire, onClick }: { eleve: EleveListe; administrable: boolean; temporaire: boolean; onClick: () => void }) {
  return (
    <article className="flex items-center gap-3 border-b border-border px-3 py-3 last:border-b-0 md:px-4 tab:py-2">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-info-soft text-info"><GraduationCap className="size-5" /></span>
      <button type="button" className="flex min-w-0 flex-1 flex-col gap-0.5 text-left tab:grid tab:min-h-10 tab:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] tab:items-center tab:gap-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring" onClick={administrable ? onClick : undefined}>
        <b className="truncate text-sm">{[eleve.nom, eleve.postnom, eleve.prenom].filter(Boolean).join(" ")}</b>
        <span className="truncate text-xs text-muted-foreground">{eleve.matricule} · {eleve.classe}</span>
        {eleve.parents.length > 0 && <span className="truncate text-xs text-muted-foreground">Parent : {eleve.parents.map((p) => p.nom).join(", ")}</span>}
      </button>
      {eleve.archive && <span className="rounded-full bg-muted px-2 py-1 text-[11px] text-muted-foreground">Archivé</span>}
    </article>
  );
}
