import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { LogOut } from "lucide-react";

import { AppShell, Colonne } from "@/components/ks/app-shell";
import { Brand, BrandMark } from "@/components/ks/brand";
import { MotDePasseForm } from "@/components/ks/mot-de-passe-form";
import { Button } from "@/components/ui/button";
import { useDeconnexion } from "@/hooks/use-deconnexion";
import { supabase } from "@/integrations/supabase/client";
import { restaurerCacheHorsLigne } from "@/lib/cache-hors-ligne";
import { contexteQueryOptions } from "@/lib/comptes-queries";

// La session vit dans le navigateur : ce garde ne peut pas s'exécuter côté serveur.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    if (!navigator.onLine) {
      const compte = restaurerCacheHorsLigne(context.queryClient);
      if (compte) return { compte };
    }
    const { data, error } = await supabase.auth.getUser();
    // Réseau présent mais Internet absent : même repli que hors ligne.
    if (!data.user && error?.name === "AuthRetryableFetchError") {
      const compte = restaurerCacheHorsLigne(context.queryClient);
      if (compte) return { compte };
    }
    if (!data.user) throw redirect({ to: "/auth" });
    const compte = await context.queryClient.fetchQuery(contexteQueryOptions(data.user.id));
    return { compte };
  },
  component: EspaceConnecte,
});

function EcranSimple({ titre, children }: { titre: string; children: React.ReactNode }) {
  const deconnecter = useDeconnexion();
  return (
    <Colonne className="overflow-y-auto">
      <header className="flex items-center gap-2 px-4 pt-4">
        <BrandMark />
        <Brand />
      </header>
      <main className="flex flex-col gap-4 px-4 pt-8 pb-8">
        <h1 className="text-2xl leading-tight">{titre}</h1>
        {children}
        <Button variant="ghost" onClick={() => void deconnecter()}>
          <LogOut /> Se déconnecter
        </Button>
      </main>
    </Colonne>
  );
}

function EspaceConnecte() {
  const { compte } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const router = useRouter();

  if (compte.statut !== "actif" || !compte.role) {
    return (
      <EcranSimple titre={compte.statut === "desactive" ? "Compte désactivé" : "Compte non configuré"}>
        <p className="text-sm text-muted-foreground">
          {compte.statut === "desactive"
            ? "Ce compte, ou son école, a été désactivé. Adressez-vous au Préfet de votre école."
            : "Aucun rôle n'est attribué à ce compte. Adressez-vous au Préfet de votre école."}
        </p>
      </EcranSimple>
    );
  }

  if (compte.doitChangerMdp) {
    return (
      <EcranSimple titre="Choisissez votre mot de passe">
        <p className="text-sm text-muted-foreground">
          Bienvenue {compte.nom}. Remplacez le mot de passe provisoire par un mot de passe connu de vous seul.
        </p>
        <MotDePasseForm
          telephone={compte.telephone}
          provisoire
          onTermine={async () => {
            await queryClient.invalidateQueries({ queryKey: ["contexte"] });
            await router.invalidate();
          }}
        />
      </EcranSimple>
    );
  }

  return (
    <AppShell compte={compte} role={compte.role}>
      <Outlet />
    </AppShell>
  );
}
