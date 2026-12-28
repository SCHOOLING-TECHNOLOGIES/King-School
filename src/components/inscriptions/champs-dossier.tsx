import type { ReactNode } from "react";

import { TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { SECTIONS, type Details } from "@/lib/dossier";

/** Toutes les rubriques du dossier. Les champs exigés portent un astérisque. */
export function ChampsDossier({ valeurs, onChange, erreurs = {}, obligatoires = [], enveloppe = (titre, champs) => <section key={titre} className="flex flex-col gap-3">{champs}</section> }: {
  valeurs: Details;
  onChange: (valeurs: Details) => void;
  erreurs?: Record<string, string>;
  obligatoires?: readonly string[];
  enveloppe?: (titre: string, champs: ReactNode) => ReactNode;
}) {
  function changer(cle: string, valeur: string) {
    const suite = { ...valeurs, [cle]: valeur };
    // Le père ou la mère déjà saisi n'est pas à retaper comme responsable.
    if (cle === "responsableLien" && (valeur === "Père" || valeur === "Mère")) {
      const parent = valeur === "Père" ? "pere" : "mere";
      for (const x of ["Nom", "Telephone", "Profession"]) suite[`responsable${x}`] ||= valeurs[`${parent}${x}`] ?? "";
    }
    onChange(suite);
  }
  return SECTIONS.map((s) => enveloppe(s.titre, <>
    <TitreSection className="mt-0">{s.titre}</TitreSection>
    <div className="grid gap-3 md:grid-cols-2">
      {s.champs.map((c) => {
        const commun = {
          label: obligatoires.includes(c.cle) ? `${c.libelle} *` : c.libelle, name: c.cle, value: valeurs[c.cle] ?? "", erreur: erreurs[c.cle] ?? null,
          onChange: (e: { target: { value: string } }) => changer(c.cle, e.target.value),
        };
        return (
          <div key={c.cle} className={c.large ? "md:col-span-2" : undefined}>
            {c.choix
              ? <ChampListe {...commun}><option value="">Choisir</option>{c.choix.map((x) => <option key={x} value={x}>{x}</option>)}</ChampListe>
              : <Champ {...commun} maxLength={c.max ?? 80} autoComplete="off" placeholder={c.type === "tel" ? "081 234 5678" : c.exemple}
                  {...(c.type === "tel" ? { type: "tel", inputMode: "tel" as const } : c.type === "nombre" ? { inputMode: "decimal" as const } : {})} />}
          </div>
        );
      })}
    </div>
  </>));
}
