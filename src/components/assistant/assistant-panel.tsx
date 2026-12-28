import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircleQuestion, Send } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEnLigne } from "@/hooks/use-en-ligne";
import { SUJETS, sujetsDe } from "@/lib/assistant";
import { cleMemoire, ecrireMemoire, lireMemoire, type Echange } from "@/lib/assistant-memoire";
import { interrogerAssistant } from "@/lib/assistant.functions";
import type { Contexte } from "@/lib/comptes.functions";
import { ongletsDe, type Role } from "@/lib/roles";
import { obtenirModeAccesProduit } from "@/lib/saas.functions";

export function AssistantPanel({ compte, role }: { compte: Contexte; role: Role }) {
  const cle = cleMemoire(compte.etablissement?.id ?? "", role, compte.userId);
  const interroger = useServerFn(interrogerAssistant);
  const enLigne = useEnLigne();
  const [question, setQuestion] = useState("");
  const [echanges, setEchanges] = useState<Echange[]>(() => lireMemoire(cle));
  const fin = useRef<HTMLDivElement>(null);
  const mode = useQuery({ queryKey: ["mode-acces-produit"], queryFn: () => obtenirModeAccesProduit() });

  // Accolades nécessaires : les navigateurs récents renvoient une promesse, que React prendrait pour un nettoyage.
  useEffect(() => {
    void fin.current?.scrollIntoView({ block: "nearest" });
  }, [echanges.length]);

  const envoi = useMutation({
    mutationFn: (q: string) => interroger({ data: { question: q } }),
    onSuccess: (r, q) => {
      if (!r.ok) return void toast.error(r.erreur);
      const suite = [...echanges, { id: crypto.randomUUID(), question: q, reponse: r.reponse }];
      setEchanges(suite);
      ecrireMemoire(cle, suite);
      setQuestion("");
    },
    onError: () => void toast.error("La réponse n'a pas pu être préparée. Réessayez."),
  });

  function poser(q: string) {
    if (q.trim().length < 2) return void toast.error("Écrivez votre question.");
    envoi.mutate(q.trim());
  }

  if (mode.isPending) return <p className="text-sm text-muted-foreground">Préparation de l'assistant…</p>;
  if (mode.isError) return <p role="alert" className="text-sm text-bad">L'assistant n'a pas pu être ouvert. Rechargez la page.</p>;
  if (mode.data.mode !== "abonne") {
    return (
      <EtatVide icone={<MessageCircleQuestion />} titre="Kin Assistant est inclus dans les offres payantes">
        <p>Le mode gratuit ne comprend pas l'assistant.</p>
        {role === "dir" && (
          <Button asChild variant="outline" className="mt-3">
            <Link to="/app/$onglet" params={{ onglet: "abonnement" }}>Voir les offres</Link>
          </Button>
        )}
      </EtatVide>
    );
  }

  const exemples = sujetsDe(role).filter((s) => s !== "aide").slice(0, 5).map((s) => SUJETS[s].exemple);
  const libelleOnglet = (id: string) => ongletsDe(role).find((o) => o.id === id)?.libelle;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-xl">Kin Assistant</h1>
          <p className="text-xs text-muted-foreground">
            Répond avec les données de votre rôle actif. Les échanges restent sur cet appareil jusqu'à la déconnexion.
          </p>
        </div>
        {echanges.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setEchanges([]);
              ecrireMemoire(cle, []);
              toast.success("Conversation effacée.");
            }}
          >
            Effacer
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-4" aria-live="polite">
        {echanges.map((e) => (
          <div key={e.id} className="flex flex-col gap-2">
            <p className="max-w-[85%] self-end rounded-[14px] rounded-br-[4px] bg-primary px-3 py-2 text-sm text-primary-foreground">{e.question}</p>
            <div className="flex max-w-[92%] flex-col gap-2 self-start rounded-[14px] rounded-bl-[4px] border border-border bg-card px-3 py-2 text-sm">
              <p>{e.reponse.texte}</p>
              {e.reponse.lignes && e.reponse.lignes.length > 0 && (
                <ul className="flex list-disc flex-col gap-1 pl-4">
                  {e.reponse.lignes.map((l, i) => <li key={i}>{l}</li>)}
                </ul>
              )}
              {e.reponse.onglet && libelleOnglet(e.reponse.onglet) && (
                <Link to="/app/$onglet" params={{ onglet: e.reponse.onglet }} className="min-h-8 self-start pt-1 font-semibold text-brand underline-offset-4 hover:underline">
                  Ouvrir {libelleOnglet(e.reponse.onglet)}
                </Link>
              )}
            </div>
          </div>
        ))}
        <div ref={fin} />
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          poser(question);
        }}
      >
        <Input aria-label="Votre question" placeholder="Posez votre question" maxLength={300} value={question} onChange={(e) => setQuestion(e.target.value)} />
        <Button type="submit" disabled={envoi.isPending || !enLigne} aria-label="Envoyer la question">
          <Send />
        </Button>
      </form>
      {!enLigne && <p className="text-xs text-muted-foreground">L'assistant a besoin d'Internet pour lire les données de l'école.</p>}
      <div className="flex flex-wrap gap-2">
        {exemples.map((x) => (
          <Button key={x} size="sm" variant="outline" className="h-auto min-h-9 text-left whitespace-normal" disabled={envoi.isPending || !enLigne} onClick={() => poser(x)}>
            {x}
          </Button>
        ))}
      </div>
    </div>
  );
}
