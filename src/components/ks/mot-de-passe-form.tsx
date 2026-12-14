import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { changerMotDePasse } from "@/lib/comptes.functions";
import { identifiantInterne } from "@/lib/telephone";

import { Champ } from "./champ";

/** Changement de son propre mot de passe. `provisoire` : premier changement après un mot de passe reçu. */
export function MotDePasseForm({
  telephone,
  provisoire = false,
  onTermine,
}: {
  telephone: string;
  provisoire?: boolean;
  onTermine: () => void | Promise<void>;
}) {
  const changer = useServerFn(changerMotDePasse);
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const resultat = await changer({ data: { actuel, nouveau } });
      if (!resultat.ok) return resultat;
      // Rouvre la session avec le nouveau mot de passe pour rester connecté.
      await supabase.auth.signInWithPassword({
        email: identifiantInterne(telephone),
        password: nouveau,
      });
      return resultat;
    },
    onSuccess: async (resultat) => {
      if (!resultat.ok) {
        setErreur(resultat.erreur);
        return;
      }
      toast.success("Mot de passe modifié.");
      await onTermine();
    },
    onError: () => setErreur("Une erreur est survenue. Réessayez."),
  });

  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (nouveau.length < 8) return setErreur("Le nouveau mot de passe doit compter au moins 8 caractères.");
    if (nouveau !== confirmation) return setErreur("Les deux mots de passe ne sont pas identiques.");
    setErreur(null);
    mutation.mutate();
  }

  return (
    <form onSubmit={soumettre} className="flex flex-col gap-3" noValidate>
      <Champ
        label={provisoire ? "Mot de passe provisoire reçu" : "Mot de passe actuel"}
        type="password"
        autoComplete="current-password"
        value={actuel}
        onChange={(e) => setActuel(e.target.value)}
        required
      />
      <Champ
        label="Nouveau mot de passe"
        type="password"
        autoComplete="new-password"
        aide="8 caractères au minimum."
        value={nouveau}
        onChange={(e) => setNouveau(e.target.value)}
        required
      />
      <Champ
        label="Confirmer le nouveau mot de passe"
        type="password"
        autoComplete="new-password"
        value={confirmation}
        onChange={(e) => setConfirmation(e.target.value)}
        required
      />
      {erreur && (
        <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
          {erreur}
        </p>
      )}
      <Button type="submit" disabled={mutation.isPending || !actuel || !nouveau}>
        {mutation.isPending ? "Enregistrement…" : "Enregistrer le mot de passe"}
      </Button>
    </form>
  );
}
