import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, FolderOpen } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Carte } from "@/components/ks/carte";
import { EtatVide } from "@/components/ks/etat-vide";
import { Alerte } from "@/components/ks/page-publique";
import { Button } from "@/components/ui/button";
import { genererFiches, lireDocument, listerDossierClasse } from "@/lib/dossiers.functions";
import { telechargerPdf } from "@/lib/fichiers";
import type { ClasseListe } from "@/lib/scolarite.functions";

const TYPES = { fiche: "Fiche d'inscription", bulletin: "Bulletin" } as const;

/** Documents PDF rangés pour chaque élève de la classe. */
export function DossierClasse({ classe, bulletinsVisibles, onFermer }: { classe: ClasseListe | null; bulletinsVisibles: boolean; onFermer: () => void }) {
  const queryClient = useQueryClient();
  const queryKey = ["scolarite", "documents", classe?.id];
  const dossier = useQuery({ queryKey, queryFn: () => listerDossierClasse({ data: { classeId: classe!.id } }), enabled: Boolean(classe) });
  const [faites, setFaites] = useState(0);
  const ouvrir = useMutation({
    mutationFn: (d: { id: string; nom: string }) => lireDocument({ data: { documentId: d.id } }),
    onSuccess: (r, d) => (r.ok ? telechargerPdf(r.pdf, d.nom) : void toast.error(r.erreur)),
    onError: () => toast.error("Le document ne s'est pas chargé. Vérifiez votre connexion."),
  });
  const manquantes = dossier.data?.sansFiche ?? [];
  const generer = useMutation({
    mutationFn: async () => {
      setFaites(0);
      let rangees = 0;
      for (let i = 0; i < manquantes.length; i += 10) {
        const r = await genererFiches({ data: { eleveIds: manquantes.slice(i, i + 10) } });
        if (!r.ok) throw new Error(r.erreur);
        rangees += r.rangees;
        setFaites(rangees);
      }
      return { rangees, total: manquantes.length };
    },
    onSuccess: ({ rangees, total }) => rangees === total
      ? toast.success(`${rangees} fiche${rangees > 1 ? "s" : ""} rangée${rangees > 1 ? "s" : ""} dans le dossier.`)
      : toast.error(`${total - rangees} fiche(s) n'ont pas été créées. Réessayez.`),
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : "Les fiches n'ont pas été créées."),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  return (
    <BottomSheet ouvert={Boolean(classe)} onFermer={onFermer} titre={`Dossier de la classe ${classe?.niveau ?? ""} ${classe?.section ?? ""}`}
      description={bulletinsVisibles ? "Fiches d'inscription et bulletins en PDF, rangés par élève." : "Fiches d'inscription en PDF, rangées par élève."}>
      {dossier.isPending && <p className="py-3 text-sm text-muted-foreground">Chargement du dossier…</p>}
      {dossier.isError && <Alerte>Le dossier ne s'est pas chargé. Fermez puis réessayez.</Alerte>}
      {manquantes.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-muted p-3 text-sm">
          <span>{manquantes.length} élève{manquantes.length > 1 ? "s" : ""} sans fiche rangée</span>
          <Button size="sm" disabled={generer.isPending} onClick={() => generer.mutate()}>{generer.isPending ? `${faites} sur ${manquantes.length}…` : "Créer les fiches"}</Button>
        </div>
      )}
      {dossier.data && (dossier.data.eleves.length ? (
        <Carte flush className="divide-y divide-border">
          {dossier.data.eleves.map((e) => (
            <div key={e.id} className="flex flex-col gap-2 p-3">
              <span className="min-w-0"><b className="block truncate text-sm">{e.nom}</b><span className="text-xs text-muted-foreground tabular-nums">{e.matricule}</span></span>
              {e.documents.length > 0 && <span className="flex flex-wrap gap-2">
                {e.documents.map((d) => (
                  <Button key={d.id} size="sm" variant="outline" disabled={ouvrir.isPending} aria-label={`Télécharger : ${TYPES[d.type]} de ${e.nom}`}
                    onClick={() => ouvrir.mutate({ id: d.id, nom: `${TYPES[d.type]} ${e.nom}` })}>
                    <FileText /> {TYPES[d.type]} <span className="font-normal text-muted-foreground">{new Date(d.date).toLocaleDateString("fr-FR")}</span>
                  </Button>
                ))}
              </span>}
            </div>
          ))}
        </Carte>
      ) : <EtatVide icone={<FolderOpen />} titre="Dossier vide"><p>Les documents apparaîtront dès qu'un élève sera inscrit dans cette classe.</p></EtatVide>)}
    </BottomSheet>
  );
}
