import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { School } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { ChampsDossier } from "@/components/inscriptions/champs-dossier";
import { BoutonPdf, FicheInscription } from "@/components/inscriptions/fiche-inscription";
import { ChoixPhoto } from "@/components/inscriptions/photo-eleve";
import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Imprimable } from "@/components/ks/impression";
import { Alerte, PagePublique } from "@/components/ks/page-publique";
import { Button } from "@/components/ui/button";
import { OBLIGATOIRES, type Details } from "@/lib/dossier";
import { demandeSchema, nouveauCode, normaliserCode, type Fiche, type SaisieDemande } from "@/lib/inscription";
import { listerEcolesOuvertes } from "@/lib/inscriptions-public";
import { deposerDemande, suivreDemande } from "@/lib/inscriptions.functions";

const TITRE = "Inscription en ligne — KIN SCHOOL";
const DESCRIPTION = "Envoyez une demande d'inscription à votre école et suivez votre dossier, sans créer de compte.";

export const Route = createFileRoute("/inscription")({
  head: () => ({
    meta: [
      { title: TITRE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITRE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Inscription,
});

const ETAPES = ["Vous remplissez le formulaire.", "L'école vérifie la demande et choisit la classe.", "L'élève reçoit son matricule sur sa fiche."];
const VIDE = {
  etablissementId: "", niveau: "", nom: "", postnom: "", prenom: "", sexe: "", dateNaissance: "", adresse: "",
};
const DETAILS: Details = { nationalite: "Congolaise" };
/** Renseignements propres à un enfant : effacés pour inscrire son frère ou sa sœur. */
const PERSONNELS = ["lieuNaissance", "ecoleProvenance", "derniereClasse", "derniereAnnee", "pourcentage", "numeroPermanent", "groupeSanguin", "sante"];
type Envoye = { fiche: Fiche; photo: string | null; pdf: string | null };

function Inscription() {
  const [suivi, setSuivi] = useState(false);
  return (
    <PagePublique
      titre="Inscription"
      resume="Aucun compte n'est nécessaire. L'école valide chaque demande."
      aside={
        <ol className="flex list-decimal flex-col gap-3 pl-5 text-base marker:font-bold marker:text-sun lg:text-lg">
          {ETAPES.map((e) => <li key={e} className="pl-1">{e}</li>)}
        </ol>
      }
    >
      <div className="grid grid-cols-2 gap-1 rounded-[12px] bg-muted p-1">
        {[false, true].map((v) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={suivi === v}
            onClick={() => setSuivi(v)}
            className={`min-h-10 rounded-[9px] px-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden ${suivi === v ? "bg-card text-foreground shadow-card" : "text-muted-foreground"}`}
          >
            {v ? "Suivre mon dossier" : "Nouvelle demande"}
          </button>
        ))}
      </div>
      {/* Le formulaire reste monté : changer d'onglet n'efface pas la saisie. */}
      <div hidden={suivi}><Formulaire visible={!suivi} /></div>
      {suivi && <Suivi />}
    </PagePublique>
  );
}

function Formulaire({ visible }: { visible: boolean }) {
  const [v, setV] = useState(VIDE);
  const [details, setDetails] = useState(DETAILS);
  const [photo, setPhoto] = useState<string | null>(null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoye, setEnvoye] = useState<Envoye | null>(null);
  // Le même numéro sert à chaque nouvel essai : une coupure de réseau ne crée pas deux dossiers.
  const numero = useRef("");
  const formulaire = useRef<HTMLFormElement>(null);
  const ecoles = useQuery({ queryKey: ["ecoles-ouvertes"], queryFn: () => listerEcolesOuvertes() });
  const ecole = ecoles.data?.find((e) => e.id === v.etablissementId);
  const champ = (nom: keyof typeof VIDE) => ({
    name: nom,
    value: v[nom],
    erreur: erreurs[nom] ?? null,
    onChange: (e: { target: { value: string } }) => {
      const { value } = e.target;
      setV((x) => ({ ...x, [nom]: value, ...(nom === "etablissementId" ? { niveau: "" } : {}) }));
      setErreurs(({ [nom]: _, ...reste }) => reste);
    },
  });

  const envoi = useMutation({
    mutationFn: (data: SaisieDemande) => deposerDemande({ data }),
    onSuccess: (r) => {
      if (!r.ok) return setErreur(r.erreur);
      setEnvoye(r);
      toast.success("Demande d'inscription envoyée.");
    },
    onError: () => setErreur("La demande n'est pas partie. Vérifiez votre connexion Internet, puis réessayez."),
  });

  function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    numero.current ||= nouveauCode();
    const saisie = { ...v, details, photo, numero: numero.current } as SaisieDemande;
    const r = demandeSchema.safeParse(saisie);
    if (r.success) return envoi.mutate(saisie);
    const parChamp: Record<string, string> = {};
    for (const i of r.error.issues) parChamp[String(i.path.at(-1))] ??= i.message;
    setErreurs(parChamp);
    setErreur("Complétez les informations signalées en rouge.");
    [...(formulaire.current?.querySelectorAll<HTMLElement>("[name]") ?? [])].find((e) => parChamp[e.getAttribute("name")!])?.focus();
  }

  if (envoye) {
    const { fiche } = envoye;
    // Une seule fiche à la fois dans la page, sinon les deux seraient imprimées.
    if (!visible) return null;
    return (
      <div className="flex flex-col gap-3">
        <div className="rounded-[14px] bg-ok-soft p-3 text-sm">
          <b className="text-ok">Demande envoyée à {fiche.ecole}.</b>
          <p className="mt-1">
            Gardez le numéro de dossier <b>{fiche.numero}</b>. Il sert à suivre la demande, puis à consulter les résultats. Ne le donnez à personne d'autre.
          </p>
        </div>
        <BoutonPdf pdf={envoye.pdf} fiche={fiche} />
        <Imprimable libelle="Imprimer la fiche"><FicheInscription fiche={fiche} photo={envoye.photo} /></Imprimable>
        <Button
          variant="ghost"
          onClick={() => {
            numero.current = "";
            // Un frère ou une sœur a souvent la même école, la même adresse et le même responsable.
            setV((x) => ({ ...x, niveau: "", nom: "", postnom: "", prenom: "", sexe: "", dateNaissance: "" }));
            setDetails((x) => Object.fromEntries(Object.entries(x).filter(([cle]) => !PERSONNELS.includes(cle))));
            setPhoto(null);
            setEnvoye(null);
          }}
        >
          Inscrire un autre enfant
        </Button>
      </div>
    );
  }
  if (ecoles.isPending) return <p className="text-sm text-muted-foreground">Chargement des écoles…</p>;
  if (ecoles.isError) {
    return (
      <div className="flex flex-col gap-3">
        <Alerte>La liste des écoles ne s'est pas chargée. Vérifiez votre connexion Internet.</Alerte>
        <Button variant="outline" onClick={() => void ecoles.refetch()}>Réessayer</Button>
      </div>
    );
  }
  if (!ecoles.data.length) {
    return (
      <EtatVide icone={<School />} titre="Aucune inscription ouverte">
        <p>Aucune école ne reçoit de demandes en ligne pour le moment. Adressez-vous directement à votre école.</p>
      </EtatVide>
    );
  }
  const deux = "grid gap-3 md:grid-cols-2";
  return (
    <form ref={formulaire} onSubmit={soumettre} className="flex flex-col gap-4" noValidate>
      <p className="text-sm text-muted-foreground">Les champs marqués d'un astérisque (*) sont obligatoires.</p>
      <Carte className="gap-3 p-4">
        <TitreSection className="mt-0">École</TitreSection>
        <div className={deux}>
          <ChampListe label="École *" {...champ("etablissementId")}>
            <option value="">Choisir une école</option>
            {ecoles.data.map((e) => <option key={e.id} value={e.id}>{e.ville ? `${e.nom} (${e.ville})` : e.nom}</option>)}
          </ChampListe>
          <ChampListe label="Classe demandée *" disabled={!ecole} {...champ("niveau")}>
            <option value="">{ecole ? "Choisir une classe" : "Choisissez d'abord l'école"}</option>
            {ecole?.niveaux.map((n) => <option key={n} value={n}>{n}</option>)}
          </ChampListe>
        </div>
        {ecole && <p className="text-xs text-muted-foreground">Inscription pour l'année scolaire {ecole.anneeScolaire}.</p>}
      </Carte>
      <Carte className="gap-3 p-4">
        <TitreSection className="mt-0">Élève</TitreSection>
        <ChoixPhoto photo={photo} onChange={setPhoto} />
        <div className={deux}>
          <Champ label="Nom *" maxLength={80} {...champ("nom")} />
          <Champ label="Postnom" maxLength={80} {...champ("postnom")} />
          <Champ label="Prénom *" maxLength={80} {...champ("prenom")} />
          <ChampListe label="Sexe *" {...champ("sexe")}>
            <option value="">Choisir</option><option value="F">Féminin</option><option value="M">Masculin</option>
          </ChampListe>
          <Champ label="Date de naissance *" type="date" {...champ("dateNaissance")} />
          <Champ label="Avenue et numéro *" maxLength={240} {...champ("adresse")} />
        </div>
      </Carte>
      <ChampsDossier
        valeurs={details}
        erreurs={erreurs}
        obligatoires={OBLIGATOIRES}
        onChange={(suite) => {
          setErreurs((x) => Object.fromEntries(Object.entries(x).filter(([cle]) => suite[cle] === details[cle])));
          setDetails(suite);
        }}
        enveloppe={(titre, champs) => <Carte key={titre} className="gap-3 p-4">{champs}</Carte>}
      />
      {erreur && <Alerte>{erreur}</Alerte>}
      <Button type="submit" size="lg" disabled={envoi.isPending}>{envoi.isPending ? "Envoi…" : "Envoyer la demande"}</Button>
      <p className="text-xs text-muted-foreground">Ces informations et la photo sont transmises uniquement à l'école choisie, pour traiter l'inscription.</p>
    </form>
  );
}

function Suivi() {
  const [numero, setNumero] = useState("");
  const [dateNaissance, setDateNaissance] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [trouve, setTrouve] = useState<Envoye | null>(null);
  const recherche = useMutation({
    mutationFn: (code: string) => suivreDemande({ data: { numero: code, dateNaissance } }),
    onSuccess: (r) => {
      if (!r.ok) return setErreur(r.erreur);
      setTrouve(r);
    },
    onError: () => setErreur("La recherche n'a pas abouti. Vérifiez votre connexion Internet, puis réessayez."),
  });
  function soumettre(e: FormEvent) {
    e.preventDefault();
    setTrouve(null);
    const code = normaliserCode(numero);
    if (!code) return setErreur("Numéro de dossier invalide. Exemple : INS-ABCDE-23456.");
    if (!dateNaissance) return setErreur("Indiquez la date de naissance de l'élève.");
    setErreur(null);
    recherche.mutate(code);
  }
  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={soumettre} className="flex flex-col gap-3" noValidate>
        <div className="grid gap-3 md:grid-cols-2">
          <Champ label="Numéro de dossier" placeholder="INS-ABCDE-23456" autoComplete="off" autoCapitalize="characters" maxLength={20} value={numero} onChange={(e) => setNumero(e.target.value)} />
          <Champ label="Date de naissance de l'élève" type="date" value={dateNaissance} onChange={(e) => setDateNaissance(e.target.value)} />
        </div>
        {erreur && <Alerte>{erreur}</Alerte>}
        <Button type="submit" size="lg" disabled={recherche.isPending}>{recherche.isPending ? "Recherche…" : "Voir mon dossier"}</Button>
      </form>
      {trouve && <>
        <BoutonPdf pdf={trouve.pdf} fiche={trouve.fiche} />
        <Imprimable libelle="Imprimer la fiche"><FicheInscription fiche={trouve.fiche} photo={trouve.photo} /></Imprimable>
        {trouve.fiche.matricule && <Button asChild variant="ghost"><Link to="/resultat">Consulter les résultats</Link></Button>}
      </>}
    </div>
  );
}
