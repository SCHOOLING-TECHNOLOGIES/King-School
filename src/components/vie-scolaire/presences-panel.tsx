import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCheck, ClipboardCheck, Plus, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { actionsHorsLigneSynchronisables, enregistrerActionTemporaire, lireEspaceTemporaire, supprimerActionTemporaire, type EspaceTemporaire } from "@/lib/mode-temporaire";
import { listerEleves, listerClasses } from "@/lib/scolarite.functions";
import { marquerNonRenseignesPresents, normaliserStatutPresence } from "@/lib/presences-calcul";
import { creerSessionAppel, enregistrerPresences, listerPresenceSession, listerSessionsAppel, type PresenceLigne } from "@/lib/vie-scolaire.functions";
import { obtenirModeAccesProduit } from "@/lib/saas.functions";
import type { Contexte } from "@/lib/comptes.functions";

const STATUTS = [
  { id: "P", label: "Présent" },
  { id: "R", label: "Retard" },
  { id: "J", label: "Absent justifié" },
  { id: "A", label: "Absent non justifié" },
] as const;

type DonneesBrouillonPresence = {
  sessionId: string;
  classeId: string;
  date: string;
  periode: string;
  eleves: PresenceLigne[];
  presences: { eleveId: string; statut: "P" | "R" | "J" | "A" | null; heureRetard: string | null; motif: string }[];
  finalisee: boolean;
};

function dateLocale() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function nouvelIdLocal() {
  return `local:${globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)}`;
}

export function PresencesPanel({ compte }: { compte: Contexte }) {
  const parent = compte.role === "parent";
  const queryClient = useQueryClient();
  const modeAcces = useQuery({ queryKey: ["mode-acces-produit"], queryFn: () => obtenirModeAccesProduit() });
  const mode = modeAcces.data?.mode;
  const [classeId, setClasseId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [date, setDate] = useState(dateLocale());
  const [periode, setPeriode] = useState("Matin");
  const [valeurs, setValeurs] = useState<Record<string, { statut: string; heure: string; motif: string }>>({});
  const [espaceTemporaire, setEspaceTemporaire] = useState<EspaceTemporaire | null>(null);
  const [horloge, setHorloge] = useState(0);
  const synchronisationEnCours = useRef(false);
  useEffect(() => {
    const actualiser = () => { setEspaceTemporaire(lireEspaceTemporaire(compte.userId)); setHorloge(Date.now()); };
    actualiser();
    const timer = window.setInterval(actualiser, 15_000);
    return () => window.clearInterval(timer);
  }, [compte.userId]);

  const classes = useQuery({ queryKey: ["scolarite", "classes"], queryFn: () => listerClasses(), enabled: !parent });
  const eleves = useQuery({ queryKey: ["scolarite", "eleves"], queryFn: () => listerEleves(), enabled: !parent });
  useEffect(() => { if (!classeId && classes.data?.length) setClasseId(classes.data[0]?.id ?? ""); }, [classeId, classes.data]);
  const classe = classes.data?.find((x) => x.id === classeId);
  const actionsPresence = useMemo(() => espaceTemporaire?.actions.filter((a) => a.type === "presence") ?? [], [espaceTemporaire]);
  const brouillons = actionsPresence.map((a) => ({ action: a, donnees: a.donnees as DonneesBrouillonPresence }));
  const brouillonActuel = [...brouillons].reverse().find((x) => x.donnees.sessionId === sessionId);
  const sessions = useQuery({
    queryKey: ["vie-scolaire", "sessions", classeId],
    queryFn: () => listerSessionsAppel({ data: { classeId } }),
    enabled: Boolean(classeId && !parent),
  });
  useEffect(() => {
    if (!sessionId.startsWith("local:") && sessions.data && !sessions.data.some((x) => x.id === sessionId)) setSessionId(sessions.data[0]?.id ?? "");
  }, [sessions.data, sessionId]);
  const session = useQuery({
    queryKey: ["vie-scolaire", "session", sessionId],
    queryFn: () => listerPresenceSession({ data: { sessionId } }),
    enabled: Boolean(sessionId && !sessionId.startsWith("local:") && !brouillonActuel && !parent),
  });
  const donneesLocales = brouillonActuel?.donnees;
  const presenceLocale = donneesLocales ? {
    session: {
      id: donneesLocales.sessionId, classeId: donneesLocales.classeId, date: donneesLocales.date, periode: donneesLocales.periode,
      nombreSaisis: donneesLocales.presences.filter((x) => x.statut !== null).length,
      presents: donneesLocales.presences.filter((x) => x.statut === "P").length,
      retards: donneesLocales.presences.filter((x) => x.statut === "R").length,
      justifies: donneesLocales.presences.filter((x) => x.statut === "J").length,
      absents: donneesLocales.presences.filter((x) => x.statut === "A").length,
    },
    eleves: donneesLocales.eleves.map((e) => {
      const p = donneesLocales.presences.find((x) => x.eleveId === e.eleveId);
      return { ...e, statut: p?.statut ?? null, heureRetard: p?.heureRetard ?? null, motif: p?.motif ?? "" };
    }),
  } : null;
  const sessionAffiche = presenceLocale ?? session.data;

  useEffect(() => {
    const lignes = sessionAffiche?.eleves;
    if (lignes) setValeurs(Object.fromEntries(lignes.map((e) => [e.eleveId, {
      statut: e.statut ?? "", heure: e.heureRetard ?? "", motif: e.motif ?? "",
    }])));
  }, [sessionId, sessionAffiche?.session.id]);

  const creer = useServerFn(creerSessionAppel);
  const enregistrer = useServerFn(enregistrerPresences);

  async function creerAppelLocal() {
    if (!classeId) return;
    if (mode === "gratuit" && !navigator.onLine) {
      toast.error("Le mode gratuit ne permet pas les actions hors ligne.");
      return;
    }
    const roster = (eleves.data ?? []).filter((e) => !e.archive && e.classeId === classeId)
      .map((e): PresenceLigne => ({ eleveId: e.id, nom: [e.nom, e.postnom, e.prenom].filter(Boolean).join(" "), matricule: e.matricule, statut: null, heureRetard: null, motif: "" }));
    if (!roster.length) {
      toast.error("Chargez la liste des élèves de cette classe avant de démarrer un appel temporaire.");
      return;
    }
    const id = nouvelIdLocal();
    const draft: DonneesBrouillonPresence = { sessionId: id, classeId, date, periode, eleves: roster, presences: [], finalisee: false };
    const espace = enregistrerActionTemporaire(compte.userId, mode === "gratuit" ? "gratuit" : "hors_ligne_abonne", "presence", draft);
    if (!espace) { toast.error("Le navigateur ne peut pas conserver ce brouillon."); return; }
    setEspaceTemporaire(espace);
    setSessionId(id);
    toast.warning(mode === "gratuit" ? "Appel temporaire sur cet appareil; expiration dans 72 heures." : "Appel hors ligne; synchronisation requise dans l'heure.");
  }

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

  async function sauvegarderLocal(draft: DonneesBrouillonPresence) {
    const espaceActuel = lireEspaceTemporaire(compte.userId);
    if (brouillonActuel && !espaceActuel) throw new Error("Le délai de conservation de ce brouillon est expiré; les anciennes données ont été effacées.");
    if (mode === "gratuit" && !navigator.onLine) throw new Error("Le mode gratuit ne permet pas les actions hors ligne.");
    if (!navigator.onLine && mode !== "abonne") throw new Error("Le mode hors ligne est réservé aux abonnés.");
    const espace = enregistrerActionTemporaire(compte.userId, mode === "gratuit" ? "gratuit" : "hors_ligne_abonne", "presence", draft);
    if (!espace) throw new Error("Le navigateur ne peut pas conserver les présences temporairement.");
    setEspaceTemporaire(espace);
    return { mode: "temporaire" as const };
  }

  const mutationEnregistrer = useMutation({
    mutationFn: async () => {
      const lignes = sessionAffiche?.eleves ?? [];
      const presences = lignes.map((e) => {
        const v = valeurs[e.eleveId];
        return { eleveId: e.eleveId, statut: normaliserStatutPresence(v?.statut),
          heureRetard: v?.statut === "R" ? (v.heure || null) : null, motif: v?.statut === "R" ? v.motif : "" };
      });
      if (!sessionAffiche || !sessionId) throw new Error("Choisissez ou créez un appel.");
      if (mode !== "abonne" || !navigator.onLine) {
        if (mode !== "gratuit" && mode !== "abonne") throw new Error("Vérification de l'abonnement en cours.");
        const draft: DonneesBrouillonPresence = {
          sessionId, classeId: sessionAffiche.session.classeId, date: sessionAffiche.session.date, periode: sessionAffiche.session.periode,
          eleves: lignes, presences, finalisee: true,
        };
        await sauvegarderLocal(draft);
        return { mode: "temporaire" as const };
      }
      let idServeur = sessionId;
      if (sessionId.startsWith("local:")) {
        const creee = await creer({ data: { classeId: sessionAffiche.session.classeId, date: sessionAffiche.session.date, periode: sessionAffiche.session.periode } });
        if (creee.ok) idServeur = creee.id;
        else {
          const existantes = await listerSessionsAppel({ data: { classeId: sessionAffiche.session.classeId } });
          const existante = existantes.find((x) => x.date === sessionAffiche.session.date && x.periode === sessionAffiche.session.periode);
          if (!existante) throw new Error(creee.erreur);
          idServeur = existante.id;
        }
      }
      const r = await enregistrer({ data: { sessionId: idServeur, presences } });
      return { mode: "serveur" as const, resultat: r, idServeur };
    },
    onSuccess: async (action) => {
      if (action.mode === "temporaire") {
        toast.warning(mode === "gratuit" ? "Présences gardées sur cet appareil; elles expireront dans 72 heures et ne seront pas synchronisées." : "Présences en attente; synchronisation requise dans l'heure.");
        setEspaceTemporaire(lireEspaceTemporaire(compte.userId));
        return;
      }
      const r = action.resultat;
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success(`${r.nombre} présence(s) enregistrée(s)${r.efface ? ` · ${r.efface} saisie(s) effacée(s)` : ""}.`);
      if (action.idServeur !== sessionId) setSessionId(action.idServeur);
      await queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "session", action.idServeur] });
      await queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "sessions", classeId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "L'appel n'a pas été enregistré."),
  });

  useEffect(() => {
    if (mode !== "abonne" || typeof window === "undefined" || !navigator.onLine) return;
    const synchroniser = async () => {
      if (synchronisationEnCours.current || !navigator.onLine) return;
      const espaceAvantSync = lireEspaceTemporaire(compte.userId);
      if (espaceAvantSync?.mode !== "hors_ligne_abonne") return;
      synchronisationEnCours.current = true;
      try {
        const actionsParSession = new Map<string, (typeof espaceAvantSync.actions)[number]>();
        for (const action of actionsHorsLigneSynchronisables(espaceAvantSync, "presence")) {
          if (action.type !== "presence") continue;
          const sessionBrouillon = (action.donnees as DonneesBrouillonPresence).sessionId;
          actionsParSession.set(sessionBrouillon, action);
        }
        for (const action of actionsParSession.values()) {
          const draft = action.donnees as DonneesBrouillonPresence;
          if (!draft.finalisee || !draft.presences.length) continue;
          let idServeur = draft.sessionId;
          if (draft.sessionId.startsWith("local:")) {
            const creee = await creer({ data: { classeId: draft.classeId, date: draft.date, periode: draft.periode } });
            if (creee.ok) idServeur = creee.id;
            else {
              const existantes = await listerSessionsAppel({ data: { classeId: draft.classeId } });
              const existante = existantes.find((x) => x.date === draft.date && x.periode === draft.periode);
              if (!existante) break;
              idServeur = existante.id;
            }
          }
          const resultat = await enregistrer({ data: { sessionId: idServeur, presences: draft.presences } });
          if (!resultat.ok) break;
          const espaceApresSync = lireEspaceTemporaire(compte.userId);
          for (const autre of espaceApresSync?.actions ?? []) {
            if (autre.type === "presence" && (autre.donnees as DonneesBrouillonPresence).sessionId === draft.sessionId) supprimerActionTemporaire(compte.userId, autre.id);
          }
          if (sessionId === draft.sessionId) setSessionId(idServeur);
          setEspaceTemporaire(lireEspaceTemporaire(compte.userId));
          await queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "sessions", draft.classeId] });
          await queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "session", idServeur] });
        }
      } catch { /* Les modifications restent en file jusqu'à la prochaine connexion ou expiration. */ }
      finally { synchronisationEnCours.current = false; }
    };
    window.addEventListener("online", synchroniser);
    void synchroniser();
    return () => window.removeEventListener("online", synchroniser);
  }, [mode, compte.userId, creer, enregistrer, queryClient, sessionId, espaceTemporaire]);

  const peutAppeler = ["dir", "prof", "surv"].includes(compte.role ?? "");
  if (parent) return (
    <Carte>
      <TitreSection className="mt-0">Signaler une absence</TitreSection>
      <p className="text-sm text-muted-foreground">Le suivi des présences n’est pas affiché dans l’espace Parent. Utilisez « Justifier une absence » pour transmettre un signalement à l’école.</p>
    </Carte>
  );

  const actionsSessionsLocales = [...brouillons].reverse().filter((x, i, arr) => arr.findIndex((y) => y.donnees.sessionId === x.donnees.sessionId) === i);
  return (
    <>
      <div><h1 className="text-xl">{compte.role === "prof" ? "Appel" : "Présences"}</h1><p className="text-xs text-muted-foreground">Les élèves non renseignés restent sans statut.</p></div>
      <ChampListe label="Classe" value={classeId} onChange={(e) => { setClasseId(e.target.value); setSessionId(""); }}>
        <option value="">Choisir une classe</option>{(classes.data ?? []).filter((x) => !x.archivee).map((x) => <option key={x.id} value={x.id}>{x.niveau} {x.section}</option>)}
      </ChampListe>
      {peutAppeler && <Carte>
        <TitreSection className="mt-0">Nouvel appel</TitreSection>
        <div className="grid grid-cols-2 gap-2"><Champ label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /><Champ label="Période" value={periode} onChange={(e) => setPeriode(e.target.value)} /></div>
        <Button disabled={!classeId || mutationCreer.isPending || !mode} onClick={() => mode === "abonne" && navigator.onLine ? mutationCreer.mutate() : void creerAppelLocal()}><Plus /> Créer l'appel</Button>
      </Carte>}
      {(sessions.data?.length || actionsSessionsLocales.length) ? <ChampListe label="Appel enregistré" value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
        {actionsSessionsLocales.map(({ action, donnees }) => <option key={action.id} value={donnees.sessionId}>{donnees.date} · {donnees.periode} · Brouillon {donnees.finalisee ? (espaceTemporaire?.mode === "gratuit" ? "(temporaire)" : "(à synchroniser)") : "(en cours)"}</option>)}
        {(sessions.data ?? []).map((s) => <option key={s.id} value={s.id}>{new Intl.DateTimeFormat("fr-FR").format(new Date(`${s.date}T00:00:00`))} · {s.periode}{mode === "abonne" ? ` · ${s.nombreSaisis} saisie(s)` : ""}</option>)}
      </ChampListe> : null}
      {sessionAffiche && <>
        {mode === "abonne" && <Carte>
          <TitreSection className="mt-0">Résumé de l'appel</TitreSection>
          <p className="text-sm">{sessionAffiche.session.nombreSaisis}/{sessionAffiche.eleves.length} renseignés</p>
          <p className="text-xs text-muted-foreground">P {sessionAffiche.session.presents} · R {sessionAffiche.session.retards} · J {sessionAffiche.session.justifies} · A {sessionAffiche.session.absents}</p>
        </Carte>}
        <Carte flush>
          {peutAppeler && <Button type="button" variant="outline" className="m-2" onClick={() => setValeurs((avant) =>
            marquerNonRenseignesPresents(sessionAffiche.eleves.map((e) => e.eleveId), avant),
          )}>Marquer les non renseignés présents</Button>}
          {sessionAffiche.eleves.map((e) => {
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
        {peutAppeler && <Button disabled={mutationEnregistrer.isPending || !mode} onClick={() => mutationEnregistrer.mutate()}><CheckCheck /> {mutationEnregistrer.isPending ? "Enregistrement…" : "Enregistrer l'appel"}</Button>}
        {brouillonActuel && <p className="flex items-center gap-2 text-xs text-muted-foreground"><RefreshCw className="size-3.5" />{brouillonActuel.donnees.finalisee ? "Données hors ligne réservées aux abonnés; synchronisation requise dans l\u0027heure." : "Données temporaires sur cet appareil, non synchronisées; expiration sous 72 heures à partir de la première action."}</p>}
      </>}
      {!sessionAffiche && classe && <EtatVide icone={<ClipboardCheck />} titre="Aucun appel sélectionné"><p>Créez un appel ou choisissez-en un dans la liste pour consulter les présences.</p></EtatVide>}
      <span className="sr-only">{horloge}</span>
    </>
  );
}
