import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { BoutonTheme, Colonne } from "@/components/ks/app-shell";
import { Brand, BrandMark } from "@/components/ks/brand";
import { Champ } from "@/components/ks/champ";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { identifiantInterne, normaliserTelephone } from "@/lib/telephone";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Connexion — KIN SCHOOL" },
      { name: "description", content: "Connectez-vous à KIN SCHOOL avec votre numéro de téléphone." },
      { property: "og:title", content: "Connexion — KIN SCHOOL" },
      { property: "og:description", content: "Connectez-vous à KIN SCHOOL avec votre numéro de téléphone." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Connexion,
});

function Connexion() {
  const navigate = useNavigate();
  const [telephone, setTelephone] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  // Déjà connecté : on ouvre directement l'application.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/app", replace: true });
    });
  }, [navigate]);

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    const numero = normaliserTelephone(telephone);
    if (!numero) return setErreur("Numéro de téléphone invalide. Exemple : 081 234 5678.");
    if (!motDePasse) return setErreur("Saisissez votre mot de passe.");
    setErreur(null);
    setEnvoi(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: identifiantInterne(numero),
      password: motDePasse,
    });
    setEnvoi(false);
    if (error) {
      setErreur(
        /banned/i.test(error.message)
          ? "Ce compte est désactivé. Adressez-vous au Préfet de votre école."
          : "Numéro ou mot de passe incorrect.",
      );
      return;
    }
    await navigate({ to: "/app", replace: true });
  }

  return (
    <Colonne className="overflow-y-auto">
      <header className="flex items-center justify-between px-4 pt-4">
        <Link to="/" className="flex items-center gap-2 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden">
          <BrandMark />
          <Brand />
        </Link>
        <BoutonTheme />
      </header>

      <main className="flex flex-col gap-4 px-4 pt-10 pb-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-[1.75rem] leading-tight">Connexion</h1>
          <p className="text-sm text-muted-foreground">
            Utilisez le numéro de téléphone et le mot de passe remis par votre école.
          </p>
        </div>

        <form onSubmit={soumettre} className="flex flex-col gap-3" noValidate>
          <Champ
            label="Numéro de téléphone"
            type="tel"
            inputMode="tel"
            autoComplete="username"
            placeholder="081 234 5678"
            value={telephone}
            onChange={(e) => setTelephone(e.target.value)}
          />
          <Champ
            label="Mot de passe"
            type="password"
            autoComplete="current-password"
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
          />
          {erreur && (
            <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
              {erreur}
            </p>
          )}
          <Button type="submit" size="lg" disabled={envoi}>
            {envoi ? "Connexion…" : "Se connecter"}
          </Button>
        </form>

        <p className="rounded-[14px] border border-border bg-muted p-3 text-[13px] text-muted-foreground">
          <b className="text-foreground">Mot de passe oublié ?</b> Adressez-vous au Préfet de votre école : il vous
          remettra un nouveau mot de passe provisoire.
        </p>
      </main>
    </Colonne>
  );
}
