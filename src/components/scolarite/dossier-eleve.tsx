import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ChampsDossier } from "@/components/inscriptions/champs-dossier";
import { FicheInscription } from "@/components/inscriptions/fiche-inscription";
import { ChoixPhoto, PhotoEleve } from "@/components/inscriptions/photo-eleve";
import { Imprimable } from "@/components/ks/impression";
import { Alerte } from "@/components/ks/page-publique";
import { Button } from "@/components/ui/button";
import type { Details } from "@/lib/dossier";
import { detailsSchema } from "@/lib/dossier";
import { enregistrerDossier, obtenirDossier, produireFiche } from "@/lib/dossiers.functions";
import { telechargerPdf } from "@/lib/fichiers";

/** Photo, fiche et renseignements complets d'un élève inscrit. */
export function DossierEleve({ eleveId, archive, code }: { eleveId: string; archive: boolean; code: string | null }) {
  const [vue, setVue] = useState<"fiche" | "saisie" | null>(null);
  const dossier = useQuery({ queryKey: ["scolarite", "dossier", eleveId], queryFn: () => obtenirDossier({ data: { eleveId } }) });
  const pdf = useMutation({
    mutationFn: () => produireFiche({ data: { eleveId } }),
    onSuccess: (r) => (r.ok ? telechargerPdf(r.pdf, `Fiche ${d?.fiche.nom} ${d?.fiche.prenom}`) : void toast.error(r.erreur)),
    onError: () => toast.error("Le PDF n'a pas été créé. Vérifiez votre connexion."),
  });
  if (dossier.isPending) return <p className="text-sm text-muted-foreground">Chargement du dossier…</p>;
  if (dossier.isError || !dossier.data.ok) return <Alerte>{dossier.data?.ok === false ? dossier.data.erreur : "Le dossier ne s'est pas chargé. Fermez puis réessayez."}</Alerte>;
  const d = dossier.data;
  const bascule = (v: "fiche" | "saisie") => setVue((x) => (x === v ? null : v));
  return (
    <>
      <div className="flex items-start gap-3">
        <PhotoEleve photo={d.photo} />
        <div className="flex min-w-0 flex-1 flex-col items-stretch gap-2 sm:items-start">
          <Button size="sm" disabled={pdf.isPending} onClick={() => pdf.mutate()}><Download /> {pdf.isPending ? "Création…" : "Fiche en PDF"}</Button>
          <Button size="sm" variant="outline" aria-expanded={vue === "fiche"} onClick={() => bascule("fiche")}>{vue === "fiche" ? "Masquer la fiche" : "Voir la fiche"}</Button>
          {!archive && <Button size="sm" variant="outline" aria-expanded={vue === "saisie"} onClick={() => bascule("saisie")}>{vue === "saisie" ? "Fermer la saisie" : "Compléter le dossier"}</Button>}
        </div>
      </div>
      {(vue === "fiche" || code) && <Imprimable libelle="Imprimer la fiche"><FicheInscription fiche={code ? { ...d.fiche, numero: code } : d.fiche} photo={d.photo} /></Imprimable>}
      {vue === "saisie" && <Saisie eleveId={eleveId} depart={d.details} photoDepart={d.photo} onFini={() => setVue(null)} />}
    </>
  );
}

function Saisie({ eleveId, depart, photoDepart, onFini }: { eleveId: string; depart: Details; photoDepart: string | null; onFini: () => void }) {
  const queryClient = useQueryClient();
  const [details, setDetails] = useState(depart);
  const [photo, setPhoto] = useState(photoDepart);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const envoi = useMutation({
    mutationFn: () => enregistrerDossier({ data: { eleveId, details, ...(photo === photoDepart ? {} : { photo }) } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Dossier enregistré.");
      if (!r.rangee) toast.warning("La fiche PDF n'a pas été rangée dans le dossier de la classe.");
      await queryClient.invalidateQueries({ queryKey: ["scolarite"] });
      onFini();
    },
    onError: () => setErreur("Le dossier n'a pas été enregistré. Vérifiez votre connexion."),
  });
  return (
    <form className="flex flex-col gap-5 rounded-[14px] border border-border p-3" noValidate onSubmit={(e) => {
      e.preventDefault();
      const r = detailsSchema.safeParse(details);
      setErreurs(r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])));
      if (!r.success) return setErreur("Corrigez les informations signalées en rouge.");
      setErreur(null);
      envoi.mutate();
    }}>
      <ChoixPhoto photo={photo} onChange={setPhoto} />
      <ChampsDossier valeurs={details} erreurs={erreurs} onChange={setDetails} />
      {erreur && <Alerte>{erreur}</Alerte>}
      <Button type="submit" disabled={envoi.isPending}>{envoi.isPending ? "Enregistrement…" : "Enregistrer le dossier"}</Button>
    </form>
  );
}
