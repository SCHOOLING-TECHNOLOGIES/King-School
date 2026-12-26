import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, CalendarDays, CheckCheck, MessageSquareText } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { cloturerConvocation, consulterConvocation, creerConvocation, listerConvocations } from "@/lib/convocations.functions";
import { listerEleves } from "@/lib/scolarite.functions";
import type { Contexte } from "@/lib/comptes.functions";

const ETIQUETTES: Record<string, string> = { nouvelle: "Nouvelle", consultee: "Consultée", cloturee: "Clôturée" };
function dateLocale() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ConvocationsPanel({ compte }: { compte: Contexte }) {
  const queryClient = useQueryClient();
  const role = compte.role;
  const equipe = role === "dir" || role === "disc";
  const parent = role === "parent";
  const [eleveId, setEleveId] = useState("");
  const [motif, setMotif] = useState("");
  const [message, setMessage] = useState("");
  const [date, setDate] = useState(dateLocale());
  const [erreur, setErreur] = useState("");
  const liste = useQuery({ queryKey: ["convocations"], queryFn: () => listerConvocations() });
  const eleves = useQuery({ queryKey: ["scolarite", "eleves"], queryFn: () => listerEleves(), enabled: ["dir", "disc", "direction", "parent"].includes(role ?? "") });
  const creer = useServerFn(creerConvocation);
  const consulter = useServerFn(consulterConvocation);
  const cloturer = useServerFn(cloturerConvocation);
  const noms = useMemo(() => new Map((eleves.data ?? []).map((e) => [e.id, `${e.nom} ${e.prenom} · ${e.matricule}`])), [eleves.data]);
  const rafraichir = () => queryClient.invalidateQueries({ queryKey: ["convocations"] });
  const creerMutation = useMutation({
    mutationFn: () => creer({ data: { eleveId, motif, message, date } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Convocation créée dans l'application.");
      setMotif(""); setMessage(""); setErreur(""); await rafraichir();
    },
    onError: () => setErreur("La convocation n'a pas été enregistrée."),
  });
  const consulterMutation = useMutation({
    mutationFn: (convocationId: string) => consulter({ data: { convocationId } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success("Convocation marquée comme consultée."); await rafraichir();
    },
    onError: () => toast.error("La consultation n'a pas été enregistrée."),
  });
  const cloturerMutation = useMutation({
    mutationFn: (convocationId: string) => cloturer({ data: { convocationId } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success("Convocation clôturée."); await rafraichir();
    },
    onError: () => toast.error("La clôture n'a pas été enregistrée."),
  });
  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (!eleveId || motif.trim().length < 3 || message.trim().length < 3) return setErreur("Choisissez un élève et complétez le motif et le message.");
    setErreur(""); creerMutation.mutate();
  }

  if (liste.isPending) return <p className="text-sm text-muted-foreground">Chargement des convocations…</p>;
  if (liste.isError) return <EtatVide icone={<Bell />} titre="Convocations indisponibles"><p>La mise à jour des convocations doit être appliquée à la base de l'école.</p></EtatVide>;
  const lignes = liste.data ?? [];
  return <div className="flex flex-col gap-3">
    <div><h1 className="text-xl">Convocations</h1><p className="text-xs text-muted-foreground">Consultation et suivi dans KIN SCHOOL.</p></div>
    <div className={equipe ? "contents tab:grid tab:grid-cols-[18rem_minmax(0,1fr)] tab:[&>*:only-child]:col-span-full tab:items-start tab:gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]" : "contents"}>
    {equipe && <Carte>
      <TitreSection className="mt-0">Créer une convocation</TitreSection>
      <form className="flex flex-col gap-3" onSubmit={soumettre} noValidate>
        <ChampListe label="Élève" value={eleveId} onChange={(e) => setEleveId(e.target.value)}><option value="">Choisir un élève</option>{(eleves.data ?? []).filter((x) => !x.archive).map((x) => <option key={x.id} value={x.id}>{x.nom} {x.prenom} · {x.classe}</option>)}</ChampListe>
        <Champ label="Motif" maxLength={160} value={motif} onChange={(e) => setMotif(e.target.value)} />
        <Champ label="Message destiné à la famille" maxLength={1200} value={message} onChange={(e) => setMessage(e.target.value)} />
        <Champ label="Date de convocation" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        {erreur && <p role="alert" className="text-sm text-bad">{erreur}</p>}
        <p className="text-xs text-muted-foreground">La convocation apparaîtra dans le compte parent. Aucun SMS ni courriel ne sera envoyé.</p>
        <Button type="submit" disabled={creerMutation.isPending || !(eleves.data?.length)}><MessageSquareText /> Créer</Button>
      </form>
    </Carte>}
    {lignes.length ? <Carte flush>{lignes.map((c: any) => <div key={c.id} className="flex flex-col gap-2 border-b border-border px-3 py-3 last:border-0">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><b className="block truncate text-sm">{noms.get(c.student_id) ?? (parent ? "Mon enfant" : "Élève")}</b><span className="text-xs text-muted-foreground"><CalendarDays className="mr-1 inline size-3" />{new Intl.DateTimeFormat("fr-FR").format(new Date(`${c.date_convocation}T00:00:00`))} · {c.motif}</span></div>
        <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] ${c.statut === "cloturee" ? "bg-ok-soft text-ok" : c.statut === "consultee" ? "bg-info-soft text-info" : "bg-warn-soft text-warn"}`}>{ETIQUETTES[c.statut] ?? c.statut}</span>
      </div>
      <p className="whitespace-pre-wrap text-sm">{c.message}</p>
      {parent && c.statut === "nouvelle" && <Button size="sm" variant="outline" disabled={consulterMutation.isPending} onClick={() => consulterMutation.mutate(c.id)}><CheckCheck /> Marquer comme consultée</Button>}
      {equipe && c.statut !== "cloturee" && <Button size="sm" variant="outline" disabled={cloturerMutation.isPending} onClick={() => cloturerMutation.mutate(c.id)}>Clôturer</Button>}
    </div>)}</Carte> : <EtatVide icone={<Bell />} titre="Aucune convocation"><p>Les convocations créées par l'école apparaîtront ici.</p></EtatVide>}
    </div>
  </div>;
}
