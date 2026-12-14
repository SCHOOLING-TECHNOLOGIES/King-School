import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCheck, ClipboardCheck, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { listerEleves, listerClasses } from "@/lib/scolarite.functions";
import { alerteAbsencesNonJustifiees, compterAbsencesNonJustifiees, marquerNonRenseignesPresents, normaliserStatutPresence } from "@/lib/presences-calcul";
import { creerSessionAppel, enregistrerPresences, listerPresenceSession, listerPresencesEleve, listerSessionsAppel } from "@/lib/vie-scolaire.functions";
import type { Contexte } from "@/lib/comptes.functions";

const STATUTS = [
  { id: "P", label: "Présent" },
  { id: "R", label: "Retard" },
  { id: "J", label: "Absent justifié" },
  { id: "A", label: "Absent non justifié" },
] as const;

function dateLocale() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function PresencesPanel({ compte }: { compte: Contexte }) {
  const parent = compte.role === "parent";
  const queryClient = useQueryClient();
  const [classeId, setClasseId] = useState("");
  const [eleveId, setEleveId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [date, setDate] = useState(dateLocale());
  const [periode, setPeriode] = useState("Matin");
  const [valeurs, setValeurs] = useState<Record<string, { statut: string; heure: string; motif: string }>>({});
  const classes = useQuery({ queryKey: ["scolarite", "classes"], queryFn: () => listerClasses(), enabled: !parent });
  const eleves = useQuery({ queryKey: ["scolarite", "eleves"], queryFn: () => listerEleves() });
  useEffect(() => { if (!classeId && classes.data?.length) setClasseId(classes.data[0]?.id ?? ""); }, [classeId, classes.data]);
  const classe = classes.data?.find((x) => x.id === classeId);
  const listeClasse = (eleves.data ?? []).filter((x) => !x.archive && (parent || x.classeId === classeId));
  useEffect(() => { if (!eleveId && listeClasse.length) setEleveId(listeClasse[0]?.id ?? ""); }, [eleveId, listeClasse]);
  const sessions = useQuery({
    queryKey: ["vie-scolaire", "sessions", classeId],
    queryFn: () => listerSessionsAppel({ data: { classeId } }),
    enabled: Boolean(classeId && !parent),
  });
  useEffect(() => {
    if (sessions.data && !sessions.data.some((x) => x.id === sessionId)) setSessionId(sessions.data[0]?.id ?? "");
  }, [sessions.data, sessionId]);
  const session = useQuery({
    queryKey: ["vie-scolaire", "session", sessionId],
    queryFn: () => listerPresenceSession({ data: { sessionId } }),
    enabled: Boolean(sessionId && !parent),
  });
  useEffect(() => {
    if (session.data?.eleves) setValeurs(Object.fromEntries(session.data.eleves.map((e) => [e.eleveId, {
      statut: e.statut ?? "", heure: e.heureRetard ?? "", motif: e.motif ?? "",
    }])));
  }, [session.data]);
  const historique = useQuery({
    queryKey: ["vie-scolaire", "eleve", eleveId],
    queryFn: () => listerPresencesEleve({ data: { eleveId } }),
    enabled: Boolean(eleveId && parent),
  });
  const creer = useServerFn(creerSessionAppel);
  const enregistrer = useServerFn(enregistrerPresences);
  const mutationCreer = useMutation({
    mutationFn: () => creer({ data: { classeId, date, periode } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success("Appel créé.");
      setSessionId(r.id);
      await queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "sessions", classeId] });
    },
    onError: () => toast.error("L'appel n'a pas pu être créé."),
  });
  const mutationEnregistrer = useMutation({
    mutationFn: () => enregistrer({ data: {
      sessionId,
      presences: (session.data?.eleves ?? []).map((e) => {
        const v = valeurs[e.eleveId];
        return { eleveId: e.eleveId, statut: normaliserStatutPresence(v?.statut),
          heureRetard: v?.statut === "R" ? (v.heure || null) : null, motif: v?.statut === "R" ? v.motif : "" };
      }),
    } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success(`${r.nombre} présence(s) enregistrée(s)${r.efface ? ` · ${r.efface} saisie(s) effacée(s)` : ""}.`);
      await queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "session", sessionId] });
      await queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "sessions", classeId] });
    },
    onError: () => toast.error("L'appel n'a pas été enregistré."),
  });
  const peutAppeler = ["dir", "prof", "surv"].includes(compte.role ?? "");
  const lignes = parent ? historique.data ?? [] : session.data?.eleves ?? [];
  const absencesNonJustifieesRecentes = parent ? compterAbsencesNonJustifiees(historique.data ?? []) : 0;

  if (parent) return (
    <>
      <h1 className="text-xl">Présences de mes enfants</h1>
      <ChampListe label="Élève" value={eleveId} onChange={(e) => setEleveId(e.target.value)}>
        <option value="">Choisir un enfant</option>
        {(eleves.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nom} {x.prenom} · {x.matricule}</option>)}
      </ChampListe>
      {alerteAbsencesNonJustifiees(historique.data ?? []) && <div role="status" className="rounded-[12px] border border-bad/30 bg-bad-soft p-3 text-sm font-semibold text-bad">
        Attention : {absencesNonJustifieesRecentes} absences non justifiées parmi les 60 derniers appels enregistrés.
      </div>}
      {lignes.length ? <Carte flush>{lignes.map((x: any, i) => <div key={`${x.date}-${i}`} className="flex items-center justify-between gap-3 border-b border-border px-3 py-2.5 last:border-0">
        <span><b className="block text-sm">{new Intl.DateTimeFormat("fr-FR").format(new Date(`${x.date}T00:00:00`))} · {x.periode}</b>{x.statut === "R" && <span className="text-xs text-muted-foreground">{x.heureRetard ?? "Retard"}{x.motif ? ` · ${x.motif}` : ""}</span>}</span>
        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${x.statut === "P" ? "bg-ok-soft text-ok" : x.statut === "A" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}>{STATUTS.find((s) => s.id === x.statut)?.label ?? x.statut}</span>
      </div>)}</Carte> : <EtatVide icone={<ClipboardCheck />} titre="Aucun appel enregistré"><p>Les présences saisies par l'école apparaîtront ici.</p></EtatVide>}
    </>
  );

  return (
    <>
      <div><h1 className="text-xl">{compte.role === "prof" ? "Appel" : "Présences"}</h1><p className="text-xs text-muted-foreground">Les élèves non renseignés restent sans statut.</p></div>
      <ChampListe label="Classe" value={classeId} onChange={(e) => { setClasseId(e.target.value); setSessionId(""); }}>
        <option value="">Choisir une classe</option>{(classes.data ?? []).filter((x) => !x.archivee).map((x) => <option key={x.id} value={x.id}>{x.niveau} {x.section}</option>)}
      </ChampListe>
      {peutAppeler && <Carte>
        <TitreSection className="mt-0">Nouvel appel</TitreSection>
        <div className="grid grid-cols-2 gap-2"><Champ label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /><Champ label="Période" value={periode} onChange={(e) => setPeriode(e.target.value)} /></div>
        <Button disabled={!classeId || mutationCreer.isPending} onClick={() => mutationCreer.mutate()}><Plus /> Créer l'appel</Button>
      </Carte>}
      {sessions.data?.length ? <ChampListe label="Appel enregistré" value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
        {sessions.data.map((s) => <option key={s.id} value={s.id}>{new Intl.DateTimeFormat("fr-FR").format(new Date(`${s.date}T00:00:00`))} · {s.periode} · {s.nombreSaisis} saisie(s)</option>)}
      </ChampListe> : null}
      {session.data && <>
        <Carte>
          <TitreSection className="mt-0">Résumé de l'appel</TitreSection>
          <p className="text-sm">{session.data.session.nombreSaisis}/{session.data.eleves.length} renseignés</p>
          <p className="text-xs text-muted-foreground">P {session.data.session.presents} · R {session.data.session.retards} · J {session.data.session.justifies} · A {session.data.session.absents}</p>
        </Carte>
        <Carte flush>
          {peutAppeler && <Button type="button" variant="outline" className="m-2" onClick={() => setValeurs((avant) =>
            marquerNonRenseignesPresents(session.data!.eleves.map((e) => e.eleveId), avant),
          )}>Marquer les non renseignés présents</Button>}
          {session.data.eleves.map((e) => {
            const v = valeurs[e.eleveId] ?? { statut: "", heure: "", motif: "" };
            return <div key={e.eleveId} className="flex flex-col gap-2 border-b border-border px-3 py-2.5 last:border-0">
              <div className="flex items-center justify-between gap-2"><span className="min-w-0"><b className="block truncate text-sm">{e.nom}</b><span className="text-[11px] text-muted-foreground">{e.matricule}</span></span>
                {peutAppeler ? <select aria-label={`Statut de ${e.nom}`} className="h-9 max-w-40 rounded-lg border border-input bg-background px-2 text-xs" value={v.statut} onChange={(ev) => setValeurs((avant) => ({ ...avant, [e.eleveId]: { ...v, statut: ev.target.value } }))}>
                  <option value="">Non renseigné</option>{STATUTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select> : <span className="text-xs">{STATUTS.find((s) => s.id === e.statut)?.label ?? "Non renseigné"}</span>}
              </div>
              {peutAppeler && v.statut === "R" && <div className="grid grid-cols-2 gap-2"><Champ label="Heure" type="time" value={v.heure} onChange={(ev) => setValeurs((a) => ({ ...a, [e.eleveId]: { ...v, heure: ev.target.value } }))} /><Champ label="Motif du retard" value={v.motif} onChange={(ev) => setValeurs((a) => ({ ...a, [e.eleveId]: { ...v, motif: ev.target.value } }))} /></div>}
            </div>;
          })}
        </Carte>
        {peutAppeler && <Button disabled={mutationEnregistrer.isPending} onClick={() => mutationEnregistrer.mutate()}><CheckCheck /> {mutationEnregistrer.isPending ? "Enregistrement…" : "Enregistrer l'appel"}</Button>}
      </>}
      {!session.data && classe && <EtatVide icone={<ClipboardCheck />} titre="Aucun appel sélectionné"><p>Créez un appel ou choisissez-en un dans la liste pour consulter les présences.</p></EtatVide>}
    </>
  );
}
