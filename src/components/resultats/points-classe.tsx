import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calculator, Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Alerte } from "@/components/ks/page-publique";
import { Button } from "@/components/ui/button";
import {
  APPRECIATIONS, clesDe, colonnesDe, DECISIONS, DOMAINES, libelleCle, maximum, unitesDe, type Appreciations, type Cle, type Colonne, type Decision, type Manque,
} from "@/lib/bulletin-rdc";
import { classerEvaluation, enregistrerSuiviBulletin, genererBulletins, obtenirPoints, reglerBulletin, type PointsClasse as Donnees } from "@/lib/bulletins.functions";
import { PROVINCES } from "@/lib/dossier";
import { telechargerPdf } from "@/lib/fichiers";
import { cn } from "@/lib/utils";

const SANS_POINT = "Aucun point validé pour le moment. Faites valider les évaluations avant de créer un bulletin.";
const nombre = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("fr-FR", { maximumFractionDigits: 1 }));
const manque = (m: Manque) => `${m.matiere} : ${m.raison === "aucune" ? "aucune évaluation" : m.raison === "a_valider" ? "évaluation à valider" : `${m.eleves} note${m.eleves > 1 ? "s" : ""} absente${m.eleves > 1 ? "s" : ""}`}`;

/** Points, pourcentages, places et bulletins d'une classe. */
export function PointsClasse({ classeId, prefet }: { classeId: string; prefet: boolean }) {
  const queryClient = useQueryClient();
  const queryKey = ["resultats", "points", classeId];
  const requete = useQuery({ queryKey, queryFn: () => obtenirPoints({ data: { classeId } }), enabled: Boolean(classeId) });
  const [choix, setChoix] = useState<Cle | null>(null);
  const [eleveId, setEleveId] = useState<string | null>(null);
  const [reglages, setReglages] = useState(false);
  const [faits, setFaits] = useState<number | null>(null);
  const donnees = requete.data?.ok ? requete.data.points : null;

  const tous = useMutation({
    mutationFn: async (d: Donnees) => {
      let parties = 0, crees = 0;
      for (let i = 0; i < d.eleves.length; i += 10) {
        setFaits(i);
        const r = await genererBulletins({ data: { classeId, eleveIds: d.eleves.slice(i, i + 10).map((e) => e.id) } });
        if (!r.ok) throw new Error(r.erreur);
        if (!r.pdf) continue;
        crees += r.nombre;
        parties++;
        telechargerPdf(r.pdf, `Bulletins ${d.classe}${d.eleves.length > 10 ? ` partie ${parties}` : ""}`);
      }
      if (!crees) throw new Error(SANS_POINT);
      return crees;
    },
    onSuccess: (n) => toast.success(`${n} bulletin${n > 1 ? "s" : ""} téléchargé${n > 1 ? "s" : ""} et rangé${n > 1 ? "s" : ""} dans le dossier de la classe.`),
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : "Les bulletins n'ont pas été créés."),
    onSettled: () => { setFaits(null); return queryClient.invalidateQueries({ queryKey: ["scolarite", "documents"] }); },
  });
  const classer = useMutation({
    mutationFn: (data: { evaluationId: string; colonne: Colonne }) => classerEvaluation({ data }),
    onSuccess: async (r) => {
      if (!r.ok) return void toast.error(r.erreur);
      toast.success("Évaluation classée.");
      await queryClient.invalidateQueries({ queryKey: ["resultats"] });
    },
    onError: () => toast.error("L'évaluation n'a pas été classée."),
  });

  if (!classeId) return <EtatVide icone={<Calculator />} titre="Choisissez une classe"><p>Les points de ses élèves apparaîtront ici.</p></EtatVide>;
  if (requete.isPending) return <p className="py-5 text-center text-sm text-muted-foreground">Calcul des points…</p>;
  if (!donnees) return (
    <div className="flex flex-col gap-3">
      <Alerte>{requete.data?.ok === false ? requete.data.erreur : "Les points ne se sont pas chargés. Vérifiez votre connexion."}</Alerte>
      <Button variant="outline" onClick={() => void requete.refetch()}>Réessayer</Button>
    </div>
  );
  const { niveau, resultat, eleves, aClasser } = donnees;
  if (!eleves.length || !resultat.matieres.length) return (
    <EtatVide icone={<Calculator />} titre="Aucun point à calculer"><p>{eleves.length ? "Ajoutez les matières de cette classe dans l'onglet Classes." : "Cette classe n'a pas d'élève."}</p></EtatVide>
  );
  const cles = clesDe(niveau);
  // Par défaut : la dernière colonne où au moins un élève a ses points complets.
  const cle = choix ?? [...cles].reverse().find((c) => eleves.some((e) => resultat.eleves[e.id]!.totaux[c])) ?? "P1";
  const lignes = eleves.map((e) => ({ ...e, total: resultat.eleves[e.id]!.totaux[cle] })).sort((a, b) => (b.total?.points ?? -1) - (a.total?.points ?? -1));
  const unite = unitesDe(niveau).find((u) => u.total === cle);
  const concernees: Cle[] = cle === "TG" ? cles : unite ? [...unite.periodes, unite.examen] : [cle];
  const manques = resultat.manques.filter((m) => concernees.includes(m.colonne));
  const jamaisNotees = concernees.filter((c): c is Colonne => (colonnesDe(niveau) as Cle[]).includes(c) && !eleves.some((e) => Object.values(resultat.eleves[e.id]!.points).some((p) => p[c] !== undefined)) && !manques.some((m) => m.colonne === c));
  const eleve = eleves.find((e) => e.id === eleveId) ?? null;
  return (
    <>
      {aClasser.length > 0 && (
        <Carte className="gap-3">
          <TitreSection className="mt-0">Évaluations à placer dans le bulletin ({aClasser.length})</TitreSection>
          <p className="text-sm text-muted-foreground">{prefet ? "Choisissez la période de chaque évaluation. Ses points seront comptés ensuite." : "Le Préfet doit choisir leur période avant que leurs points soient comptés."}</p>
          {prefet && <div className="grid gap-3 md:grid-cols-2">{aClasser.map((e) => (
            <ChampListe key={e.id} label={`${e.matiere} : ${e.titre} (${new Date(`${e.date}T12:00:00`).toLocaleDateString("fr-FR")})`} value="" disabled={classer.isPending}
              onChange={(x) => x.target.value && classer.mutate({ evaluationId: e.id, colonne: x.target.value as Colonne })}>
              <option value="">Choisir la période</option>
              {colonnesDe(niveau).map((c) => <option key={c} value={c}>{libelleCle(c, niveau)}</option>)}
            </ChampListe>
          ))}</div>}
        </Carte>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1 md:max-w-xs"><ChampListe label="Points à afficher" value={cle} onChange={(e) => setChoix(e.target.value as Cle)}>
          {cles.map((c) => <option key={c} value={c}>{libelleCle(c, niveau)}</option>)}
        </ChampListe></div>
        <Button className="min-h-11" disabled={tous.isPending} onClick={() => tous.mutate(donnees)}><Download /> {faits === null ? "Bulletins de la classe" : `${faits} sur ${eleves.length}…`}</Button>
        {prefet && <Button variant="outline" className="min-h-11" onClick={() => setReglages(true)}>Réglages du bulletin</Button>}
      </div>
      {(manques.length > 0 || jamaisNotees.length > 0) && (
        <details className="rounded-[12px] bg-warn-soft px-3 py-2 text-sm">
          <summary className="cursor-pointer font-semibold text-warn">Points incomplets : les places attendent toutes les notes</summary>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
            {jamaisNotees.length > 0 && <li>Pas encore de notes : {jamaisNotees.map((c) => libelleCle(c, niveau).toLowerCase()).join(" ; ")}</li>}
            {manques.map((m) => <li key={`${m.matiere}${m.colonne}`}>{libelleCle(m.colonne, niveau)}, {manque(m)}</li>)}
          </ul>
        </details>
      )}
      <Carte flush>
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">{libelleCle(cle, niveau)}</caption>
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr><th className="px-3 py-2 text-left">Élève</th><th className="px-2 py-2 text-right">Points / {nombre(resultat.maxima[cle])}</th><th className="px-2 py-2 text-right">%</th><th className="px-3 py-2 text-right">Place</th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {lignes.map((e) => (
              <tr key={e.id}>
                <td className="px-3 py-1.5"><button type="button" className="min-h-10 text-left font-semibold text-info underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden" onClick={() => setEleveId(e.id)}>{e.nom}</button></td>
                <td className="px-2 text-right">{e.total ? nombre(e.total.points) : <span className="text-muted-foreground">Incomplet</span>}</td>
                <td className={cn("px-2 text-right font-semibold", e.total && e.total.pourcentage < 50 && "text-bad")}>{nombre(e.total?.pourcentage)}</td>
                <td className="px-3 text-right">{e.total?.place ? `${e.total.place}/${eleves.length}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Carte>
      <p className="text-xs text-muted-foreground">Par branche, une période vaut 10 points par coefficient et l'examen vaut le double. Une note absente n'est jamais comptée comme un zéro.</p>
      <BulletinEleve key={eleve?.id} donnees={donnees} eleve={eleve} classeId={classeId} onFermer={() => setEleveId(null)} />
      {prefet && <Reglages key={`${classeId}-${reglages}`} ouvert={reglages} donnees={donnees} classeId={classeId} onFermer={() => setReglages(false)} />}
    </>
  );
}

function BulletinEleve({ donnees, eleve, classeId, onFermer }: { donnees: Donnees; eleve: Donnees["eleves"][number] | null; classeId: string; onFermer: () => void }) {
  const queryClient = useQueryClient();
  const [appreciations, setAppreciations] = useState<Appreciations>(eleve?.appreciations ?? {});
  const [decision, setDecision] = useState<Decision>(eleve?.decision ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const { niveau, resultat } = donnees;
  const cles = clesDe(niveau);
  const enregistrer = async () => {
    const r = await enregistrerSuiviBulletin({ data: { eleveId: eleve!.id, appreciations, decision } });
    if (!r.ok) throw new Error(r.erreur);
    await queryClient.invalidateQueries({ queryKey: ["resultats", "points", classeId] });
  };
  const surErreur = (e: unknown) => setErreur(e instanceof Error && e.message ? e.message : "L'enregistrement n'a pas abouti.");
  const suivi = useMutation({ mutationFn: enregistrer, onSuccess: () => { setErreur(null); toast.success("Appréciations enregistrées."); }, onError: surErreur });
  // Le PDF contient toujours ce qui est affiché : la saisie est enregistrée avant.
  const pdf = useMutation({
    mutationFn: async () => {
      await enregistrer();
      const r = await genererBulletins({ data: { classeId, eleveIds: [eleve!.id] } });
      if (!r.ok) throw new Error(r.erreur);
      if (!r.pdf) throw new Error(SANS_POINT);
      return r.pdf;
    },
    onSuccess: async (contenu) => {
      setErreur(null);
      telechargerPdf(contenu, `Bulletin ${eleve!.nom}`);
      toast.success("Bulletin téléchargé et rangé dans le dossier de la classe.");
      await queryClient.invalidateQueries({ queryKey: ["scolarite", "documents"] });
    },
    onError: surErreur,
  });
  const occupe = suivi.isPending || pdf.isPending;
  const b = eleve ? resultat.eleves[eleve.id]! : null;
  const cellule = "border-l border-border px-2 py-1.5 text-right whitespace-nowrap";
  return (
    <BottomSheet large ouvert={Boolean(eleve)} onFermer={onFermer} titre={eleve?.nom ?? "Bulletin"} description={`${donnees.classe}, ${eleve?.matricule ?? ""}`}>
      {eleve && b && <>
        <div className="overflow-x-auto rounded-[12px] border border-border" tabIndex={0} role="region" aria-label="Points par branche">
          <table className="w-full text-xs tabular-nums">
            <thead className="bg-muted"><tr>
              <th className="sticky left-0 bg-muted px-2 py-2 text-left">Branche</th>
              {cles.map((c) => <th key={c} title={libelleCle(c, niveau)} className={cellule}>{c.startsWith("TOT") ? `Total ${c[3]}` : c === "TG" ? "T.G." : c.startsWith("EX") ? `Exam. ${c[2]}` : `${c[1]}${c === "P1" ? "re" : "e"} P`}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-border">
              {resultat.matieres.map((m) => <tr key={m.id}>
                <th className="sticky left-0 max-w-32 bg-card px-2 py-1.5 text-left font-semibold">{m.nom}</th>
                {cles.map((c) => { const v = b.points[m.id]?.[c], max = maximum(c, m.coefficient, niveau); return (
                  <td key={c} className={cn(cellule, v !== undefined && v < max / 2 && "text-bad")}>{v === undefined ? "" : nombre(v)}<span className="text-muted-foreground">/{nombre(max)}</span></td>
                ); })}
              </tr>)}
              {([["Totaux", (c) => nombre(b.totaux[c]?.points)], ["Pourcentage", (c) => nombre(b.totaux[c]?.pourcentage)], ["Place", (c) => (b.totaux[c]?.place ? `${b.totaux[c]!.place}/${donnees.eleves.length}` : "")]] as [string, (c: Cle) => string][]).map(([libelle, valeur]) => (
                <tr key={libelle} className="bg-muted font-bold"><th className="sticky left-0 bg-muted px-2 py-1.5 text-left">{libelle}</th>{cles.map((c) => <td key={c} className={cellule}>{valeur(c)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <TitreSection>Application et conduite</TitreSection>
        <div className="grid gap-x-4 gap-y-2 md:grid-cols-2">
          {unitesDe(niveau).flatMap((u) => u.periodes).map((c) => (
            <fieldset key={c} className="grid grid-cols-2 gap-2">
              <legend className="mb-1 text-sm font-semibold">{libelleCle(c)}</legend>
              {(["application", "conduite"] as const).map((x) => (
                <ChampListe key={x} label={x === "application" ? "Application" : "Conduite"} value={appreciations[c]?.[x] ?? ""} onChange={(e) => setAppreciations((a) => ({ ...a, [c]: { ...a[c], [x]: e.target.value } }))}>
                  <option value="">À remplir</option>
                  {Object.entries(APPRECIATIONS).map(([v, l]) => <option key={v} value={v}>{l} ({v})</option>)}
                </ChampListe>
              ))}
            </fieldset>
          ))}
        </div>
        <ChampListe label="Décision de fin d'année" value={decision} onChange={(e) => setDecision(e.target.value as Decision)}>
          {Object.entries(DECISIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </ChampListe>
        {erreur && <Alerte>{erreur}</Alerte>}
        <Button disabled={occupe} onClick={() => pdf.mutate()}><Download /> {pdf.isPending ? "Création du bulletin…" : "Télécharger le bulletin en PDF"}</Button>
        <Button variant="outline" disabled={occupe} onClick={() => suivi.mutate()}>{suivi.isPending ? "Enregistrement…" : "Enregistrer les appréciations"}</Button>
      </>}
    </BottomSheet>
  );
}

function Reglages({ ouvert, donnees, classeId, onFermer }: { ouvert: boolean; donnees: Donnees; classeId: string; onFermer: () => void }) {
  const queryClient = useQueryClient();
  const [ecole, setEcole] = useState({ province: donnees.ecole.province, commune: donnees.ecole.commune, code: donnees.ecole.code });
  const [domaines, setDomaines] = useState(() => Object.fromEntries(donnees.resultat.matieres.map((m) => [m.id, m.domaine])));
  const [erreur, setErreur] = useState<string | null>(null);
  const envoi = useMutation({
    mutationFn: () => reglerBulletin({ data: { classeId, ecole, domaines: domaines as Record<string, "" | (typeof DOMAINES)[number]> } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Réglages du bulletin enregistrés.");
      await queryClient.invalidateQueries({ queryKey: ["resultats", "points"] });
      onFermer();
    },
    onError: () => setErreur("Les réglages n'ont pas été enregistrés."),
  });
  return (
    <BottomSheet ouvert={ouvert} onFermer={onFermer} titre="Réglages du bulletin" description="Ces informations sont imprimées sur chaque bulletin.">
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); envoi.mutate(); }}>
        <TitreSection className="mt-0">École</TitreSection>
        <div className="grid gap-3 md:grid-cols-2">
          <ChampListe label="Province" value={ecole.province} onChange={(e) => setEcole({ ...ecole, province: e.target.value })}>
            <option value="">Choisir</option>{PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
          </ChampListe>
          <Champ label="Commune ou territoire" maxLength={80} value={ecole.commune} onChange={(e) => setEcole({ ...ecole, commune: e.target.value })} />
          <Champ label="Code de l'école" maxLength={40} value={ecole.code} onChange={(e) => setEcole({ ...ecole, code: e.target.value })} />
        </div>
        <TitreSection>Domaine de chaque branche, {donnees.classe}</TitreSection>
        <div className="grid gap-3 md:grid-cols-2">
          {donnees.resultat.matieres.map((m) => (
            <ChampListe key={m.id} label={`${m.nom} (${nombre(m.coefficient * 10)} points par période)`} value={domaines[m.id] ?? ""} onChange={(e) => setDomaines({ ...domaines, [m.id]: e.target.value })}>
              <option value="">Non précisé</option>{DOMAINES.map((d) => <option key={d} value={d}>{d}</option>)}
            </ChampListe>
          ))}
        </div>
        {erreur && <Alerte>{erreur}</Alerte>}
        <Button type="submit" disabled={envoi.isPending}>{envoi.isPending ? "Enregistrement…" : "Enregistrer les réglages"}</Button>
      </form>
    </BottomSheet>
  );
}
