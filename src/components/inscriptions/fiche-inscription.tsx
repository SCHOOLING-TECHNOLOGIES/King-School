import { Download } from "lucide-react";

import { Brand } from "@/components/ks/brand";
import { Chip, type TonChip } from "@/components/ks/chip";
import { Button } from "@/components/ui/button";
import { SECTIONS } from "@/lib/dossier";
import { telechargerPdf } from "@/lib/fichiers";
import type { Fiche } from "@/lib/inscription";
import { formaterTelephone } from "@/lib/telephone";

import { PhotoEleve } from "./photo-eleve";

const STATUTS: Record<Fiche["statut"], { texte: string; ton: TonChip }> = {
  en_attente: { texte: "En attente de validation", ton: "warn" },
  acceptee: { texte: "Inscription acceptée", ton: "ok" },
  refusee: { texte: "Demande refusée", ton: "bad" },
  inscrit: { texte: "Élève inscrit", ton: "ok" },
};
const SEXES = { F: "Féminin", M: "Masculin" };

/** Une date de naissance reste celle saisie, quel que soit le fuseau horaire de l'appareil. */
const dateLongue = (d: string) =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", ...(d.length === 10 ? { timeZone: "UTC" } : {}) }).format(new Date(d));

/** Le PDF est produit par le serveur ; sans lui, l'impression reste possible. */
export function BoutonPdf({ pdf, fiche }: { pdf: string | null | undefined; fiche: Fiche }) {
  if (!pdf) return null;
  return <Button type="button" onClick={() => telechargerPdf(pdf, `Fiche ${fiche.nom} ${fiche.prenom}`)}><Download /> Télécharger la fiche en PDF</Button>;
}

export function FicheInscription({ fiche, photo }: { fiche: Fiche; photo?: string | null | undefined }) {
  const statut = STATUTS[fiche.statut];
  type Ligne = [string, string | null | undefined];
  const eleve: Ligne[] = [
    ["Nom", fiche.nom],
    ["Postnom", fiche.postnom],
    ["Prénom", fiche.prenom],
    ["Sexe", fiche.sexe && SEXES[fiche.sexe]],
    ["Date de naissance", fiche.dateNaissance && dateLongue(fiche.dateNaissance)],
    ["Adresse", fiche.adresse],
    [fiche.matricule ? "Classe" : "Classe demandée", fiche.classe],
    ["Demande envoyée le", fiche.date && dateLongue(fiche.date)],
  ];
  const rubriques: { titre: string; lignes: Ligne[] }[] = [
    { titre: "Élève", lignes: eleve },
    ...SECTIONS.map((s) => ({ titre: s.titre, lignes: s.champs.map((c): Ligne => {
      const v = fiche.details[c.cle];
      return [c.libelle, v && (c.type === "tel" ? formaterTelephone(v) : c.type === "nombre" ? `${v.replace(".", ",")} %` : v)];
    }) })),
  ].map((r) => ({ ...r, lignes: r.lignes.filter(([, valeur]) => valeur) })).filter((r) => r.lignes.length);
  return (
    <article className="rounded-[14px] border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Brand className="text-sm" />
          <h2 className="mt-1 text-xl">Fiche d'inscription</h2>
          <p className="text-sm text-muted-foreground">{fiche.ecole}, année scolaire {fiche.anneeScolaire}</p>
          <Chip ton={statut.ton} className="mt-2">{statut.texte}</Chip>
        </div>
        <PhotoEleve photo={photo} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-[10px] bg-muted p-2.5">
          <dt className="text-xs text-muted-foreground">Matricule</dt>
          <dd className="font-bold tabular-nums">{fiche.matricule ?? (fiche.statut === "refusee" ? "Aucun" : "Après validation")}</dd>
        </div>
        {fiche.numero && (
          <div className="rounded-[10px] bg-muted p-2.5">
            <dt className="text-xs text-muted-foreground">{fiche.statut === "inscrit" ? "Code de résultats" : "Numéro de dossier"}</dt>
            <dd className="text-sm font-bold whitespace-nowrap tabular-nums">{fiche.numero}</dd>
          </div>
        )}
      </dl>
      {fiche.motifRefus && <p className="mt-3 text-sm"><b>Motif du refus :</b> {fiche.motifRefus}</p>}
      {rubriques.map((r) => (
        <section key={r.titre} className="mt-4">
          <h3 className="border-b border-border pb-1 text-sm font-bold">{r.titre}</h3>
          <dl className="divide-y divide-border">
            {r.lignes.map(([libelle, valeur]) => (
              <div key={libelle} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 py-1.5 text-sm">
                <dt className="text-muted-foreground">{libelle}</dt>
                <dd className="font-semibold break-words">{valeur}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <div className="mt-8 hidden grid-cols-2 gap-8 text-sm print:grid">
        <p className="border-t border-border pt-1">Signature du responsable</p>
        <p className="border-t border-border pt-1">Cachet et signature de l'école</p>
      </div>
    </article>
  );
}
