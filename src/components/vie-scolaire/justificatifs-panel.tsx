import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ClipboardCheck, FileText, Plus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Carte } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import type { Contexte } from "@/lib/comptes.functions";
import { listerEleves } from "@/lib/scolarite.functions";
import { creerJustificatif, listerJustificatifs, traiterJustificatif } from "@/lib/vie-scolaire.functions";

const LIBELLES: Record<string, string> = { a_traiter: "À traiter", valide: "Validé", rejete: "Refusé" };

export function JustificatifsPanel({ compte }: { compte: Contexte }) {
  const parent = compte.role === "parent";
  const peutTraiter = ["dir", "surv"].includes(compte.role ?? "");
  const queryClient = useQueryClient();
  const eleves = useQuery({ queryKey: ["scolarite", "eleves"], queryFn: () => listerEleves(), enabled: ["dir", "direction", "surv", "parent"].includes(compte.role ?? "") });
  const justificatifs = useQuery({ queryKey: ["vie-scolaire", "justificatifs"], queryFn: () => listerJustificatifs() });
  const creer = useServerFn(creerJustificatif);
  const traiter = useServerFn(traiterJustificatif);
  const enfants = (eleves.data ?? []).filter((eleve) => !eleve.archive);
  const [eleveId, setEleveId] = useState("");
  const [dateAbsence, setDateAbsence] = useState("");
  const [texte, setTexte] = useState("");
  const [reponse, setReponse] = useState("");

  useEffect(() => {
    if (!eleveId && enfants.length) setEleveId(enfants[0]?.id ?? "");
  }, [eleveId, enfants]);

  const actualiser = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "justificatifs"] }),
    queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "eleve"] }),
    queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "session"] }),
  ]).then(() => undefined);

  const mutationCreer = useMutation({
    mutationFn: () => creer({ data: { eleveId, dateAbsence, texte } }),
    onSuccess: async (resultat) => {
      if (!resultat.ok) { toast.error(resultat.erreur); return; }
      toast.success("Justificatif envoyé à l'école.");
      setTexte("");
      setDateAbsence("");
      await actualiser();
    },
    onError: () => toast.error("Le justificatif n'a pas pu être envoyé."),
  });

  const mutationTraiter = useMutation({
    mutationFn: ({ justificatifId, decision }: { justificatifId: string; decision: "valide" | "rejete" }) =>
      traiter({ data: { justificatifId, decision, reponse } }),
    onSuccess: async (resultat) => {
      if (!resultat.ok) { toast.error(resultat.erreur); return; }
      toast.success("Justificatif traité.");
      setReponse("");
      await actualiser();
    },
    onError: () => toast.error("Le justificatif n'a pas pu être traité."),
  });

  function soumettre(event: FormEvent) {
    event.preventDefault();
    if (!eleveId || !dateAbsence || texte.trim().length < 3) {
      toast.error("Choisissez un enfant, une date et expliquez l'absence.");
      return;
    }
    mutationCreer.mutate();
  }

  const nomParId = new Map((eleves.data ?? []).map((eleve) => [eleve.id, `${eleve.nom} ${eleve.prenom}`]));

  return (
    <>
      <div>
        <h1 className="text-xl">{parent ? "Signaler une absence" : "Justificatifs d'absence"}</h1>
        <p className="text-xs text-muted-foreground">Une absence n'est justifiée qu'après validation par l'école.</p>
      </div>

      {parent && <Carte className="md:max-w-xl md:p-5">
        <form className="flex flex-col gap-3" onSubmit={soumettre}>
          <ChampListe label="Enfant" value={eleveId} onChange={(event) => setEleveId(event.target.value)}>
            <option value="">Choisir un enfant</option>
            {enfants.map((eleve) => <option key={eleve.id} value={eleve.id}>{eleve.nom} {eleve.prenom} · {eleve.matricule}</option>)}
          </ChampListe>
          <Champ label="Date de l'absence" type="date" value={dateAbsence} onChange={(event) => setDateAbsence(event.target.value)} />
          <Champ label="Motif" value={texte} maxLength={1000} onChange={(event) => setTexte(event.target.value)} />
          <Button type="submit" disabled={mutationCreer.isPending || !enfants.length}>
            <Plus /> {mutationCreer.isPending ? "Envoi…" : "Envoyer le justificatif"}
          </Button>
        </form>
      </Carte>}

      {justificatifs.isPending ? <p className="py-6 text-center text-sm text-muted-foreground">Chargement…</p>
        : justificatifs.isError ? <EtatVide icone={<FileText />} titre="Données indisponibles"><p>Réessayez de charger les justificatifs.</p><Button variant="outline" size="sm" onClick={() => void justificatifs.refetch()}>Réessayer</Button></EtatVide>
        : justificatifs.data?.length ? <div className="flex flex-col gap-2 md:grid md:grid-cols-2 md:items-start md:gap-3">{justificatifs.data.map((item) => <Carte key={item.id}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><b className="block truncate text-sm">{nomParId.get(item.student_id) ?? "Élève"}</b><span className="text-xs text-muted-foreground">{new Intl.DateTimeFormat("fr-FR").format(new Date(`${item.date_absence}T00:00:00`))}</span></div>
            <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] ${item.statut === "valide" ? "bg-ok-soft text-ok" : item.statut === "rejete" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}>{LIBELLES[item.statut] ?? item.statut}</span>
          </div>
          <p className="text-sm">{item.texte}</p>
          {item.reponse && <p className="rounded-[10px] bg-muted p-2 text-xs">Réponse de l'école : {item.reponse}</p>}
          {peutTraiter && item.statut === "a_traiter" && <>
            <Champ label="Réponse (facultative)" value={reponse} maxLength={500} onChange={(event) => setReponse(event.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" disabled={mutationTraiter.isPending} onClick={() => mutationTraiter.mutate({ justificatifId: item.id, decision: "rejete" })}>Refuser</Button>
              <Button type="button" disabled={mutationTraiter.isPending} onClick={() => mutationTraiter.mutate({ justificatifId: item.id, decision: "valide" })}><ClipboardCheck /> Valider</Button>
            </div>
          </>}
        </Carte>)}</div>
        : <EtatVide icone={<FileText />} titre="Aucun justificatif"><p>{parent ? "Les justificatifs envoyés apparaîtront ici." : "Les justificatifs soumis par les parents apparaîtront ici."}</p></EtatVide>}
    </>
  );
}
