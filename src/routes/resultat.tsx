import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { Brand } from "@/components/ks/brand";
import { Champ } from "@/components/ks/champ";
import { Chip } from "@/components/ks/chip";
import { EtatVide } from "@/components/ks/etat-vide";
import { Imprimable } from "@/components/ks/impression";
import { Alerte, PagePublique } from "@/components/ks/page-publique";
import { Button } from "@/components/ui/button";
import { normaliserCode, normaliserMatricule } from "@/lib/inscription";
import { consulterResultats, type ResultatsEleve } from "@/lib/resultats.functions";

const TITRE = "Résultats — KIN SCHOOL";
const DESCRIPTION = "Consultez les résultats publiés par l'école avec le matricule et le code personnel de l'élève.";

export const Route = createFileRoute("/resultat")({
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
  component: Resultat,
});

const note = (n: number | null) => (n === null ? "—" : `${n.toFixed(2).replace(".", ",")}/20`);

function Resultat() {
  const [matricule, setMatricule] = useState("");
  const [code, setCode] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [resultats, setResultats] = useState<ResultatsEleve | null>(null);
  const recherche = useMutation({
    mutationFn: () => consulterResultats({ data: { matricule, code } }),
    onSuccess: (r) => (r.ok ? setResultats(r.resultats) : setErreur(r.erreur)),
    onError: () => setErreur("Les résultats ne se sont pas chargés. Vérifiez votre connexion Internet, puis réessayez."),
  });
  // Le bouton attend que la page réponde : un clic trop rapide serait perdu.
  const [prete, setPrete] = useState(false);
  useEffect(() => setPrete(true), []);
  function soumettre(e: FormEvent) {
    e.preventDefault();
    setResultats(null);
    if (!normaliserMatricule(matricule)) return setErreur("Matricule invalide. Exemple : KS-26-0001.");
    if (!normaliserCode(code)) return setErreur("Code invalide. Il figure sur la fiche remise par l'école.");
    setErreur(null);
    recherche.mutate();
  }
  return (
    <PagePublique
      titre="Résultats"
      resume="Saisissez le matricule de l'élève et son code personnel."
      aside={<p className="text-base lg:text-lg">Seuls les trimestres publiés par l'école apparaissent. Le code protège les notes de chaque élève : gardez-le pour vous.</p>}
    >
      <form onSubmit={soumettre} className="flex flex-col gap-3" noValidate>
        <div className="grid gap-3 md:grid-cols-2">
          <Champ label="Matricule" placeholder="KS-26-0001" autoComplete="off" autoCapitalize="characters" maxLength={20} value={matricule} onChange={(e) => setMatricule(e.target.value)} />
          <Champ label="Code personnel" placeholder="ABCDE-23456" autoComplete="off" autoCapitalize="characters" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
        {erreur && <Alerte>{erreur}</Alerte>}
        <Button type="submit" size="lg" disabled={!prete || recherche.isPending}>{recherche.isPending ? "Recherche…" : "Voir les résultats"}</Button>
      </form>
      {!resultats && (
        <p className="rounded-[14px] border border-border bg-muted p-3 text-[13px] text-muted-foreground">
          <b className="text-foreground">Où trouver le code ?</b> Après une inscription en ligne, c'est le numéro de dossier (INS-…). Sinon, demandez-le à la direction de l'école.
        </p>
      )}
      {resultats && (resultats.trimestres.length
        ? <Imprimable libelle="Imprimer ou enregistrer les résultats"><Releve r={resultats} /></Imprimable>
        : <EtatVide icone={<FileText />} titre="Pas encore de résultats"><p>L'école n'a publié aucun trimestre pour {resultats.nom} ({resultats.classe}).</p></EtatVide>)}
    </PagePublique>
  );
}

function Releve({ r }: { r: ResultatsEleve }) {
  return (
    <article className="flex flex-col gap-4 rounded-[14px] border border-border bg-card p-4">
      <div>
        <Brand className="text-sm" />
        <h2 className="mt-1 text-xl">{r.nom}</h2>
        <p className="text-sm text-muted-foreground">{r.matricule}, {r.classe}</p>
        <p className="text-sm text-muted-foreground">{r.ecole}, année scolaire {r.anneeScolaire}</p>
      </div>
      {r.trimestres.map((t) => (
        <section key={t.titre} className="border-t border-border pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base">{t.titre}</h3>
            <Chip ton={t.complet ? "ok" : "warn"}>{t.complet ? "Complet" : "Provisoire"}</Chip>
          </div>
          <table className="mt-2 w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 font-semibold">Matière</th><th className="px-2 py-1 text-right font-semibold">Coef.</th><th className="py-1 text-right font-semibold">Moyenne</th></tr></thead>
            <tbody>
              {t.matieres.map((m) => (
                <tr key={m.matiereId} className="border-t border-border">
                  <td className="py-1.5">{m.nom}</td>
                  <td className="px-2 text-right tabular-nums">{m.coefficient}</td>
                  <td className="text-right font-semibold tabular-nums">{note(m.moyenne)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border font-bold"><td className="py-2" colSpan={2}>Moyenne générale</td><td className="text-right tabular-nums">{note(t.moyenne)}</td></tr>
              {t.rang !== null && <tr><td colSpan={2}>Rang</td><td className="text-right font-semibold">{t.rang === 1 ? "1er" : `${t.rang}e`} sur {t.effectif}</td></tr>}
            </tfoot>
          </table>
          {t.complet && t.rang === null && <p className="mt-2 text-xs text-muted-foreground">Le rang apparaît quand toutes les notes de la classe sont saisies et validées.</p>}
          {!t.complet && <p className="mt-2 text-xs text-muted-foreground">Il manque encore des notes. La moyenne peut changer et le rang n'est pas calculé.</p>}
        </section>
      ))}
    </article>
  );
}
