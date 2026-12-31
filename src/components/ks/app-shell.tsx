import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, Download, LogOut, Moon, Sun, UserRound } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useDeconnexion } from "@/hooks/use-deconnexion";
import { useEnLigne } from "@/hooks/use-en-ligne";
import { useInstallation } from "@/hooks/use-installation";
import { garderCacheHorsLigne } from "@/lib/cache-hors-ligne";
import { useTheme } from "@/hooks/use-theme";
import { choisirRoleActif, type Contexte } from "@/lib/comptes.functions";
import { LIBELLE_ROLE, ongletsDe, premierOnglet, type Role } from "@/lib/roles";
import { formaterTelephone } from "@/lib/telephone";
import { cn } from "@/lib/utils";

import { BandeauReseau } from "@/components/ks/bandeau-reseau";
import { BottomSheet } from "./bottom-sheet";
import { Brand, BrandMark } from "./brand";
import { Chip } from "./chip";
import { ICONES } from "./icones";
import { MotDePasseForm } from "./mot-de-passe-form";

/** Colonne « téléphone » de 440 px pour les écrans hors application ; une fiche centrée sur grand écran. */
export function Colonne({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "mx-auto flex h-dvh w-full max-w-[440px] flex-col bg-card sm:border-x sm:border-border",
        "md:my-[8dvh] md:h-auto md:max-h-[84dvh] md:rounded-[18px] md:border",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function BoutonTheme() {
  const { sombre, basculer } = useTheme();
  return (
    <Button
      variant="secondary"
      size="icon"
      className="border border-border"
      onClick={basculer}
      aria-label={sombre ? "Passer au thème clair" : "Passer au thème sombre"}
    >
      {sombre ? <Sun /> : <Moon />}
    </Button>
  );
}

function PastilleReseau() {
  const enLigne = useEnLigne();
  return (
    <span
      role="status"
      className={cn(
        "rounded-full border px-2.5 py-1 text-xs font-semibold",
        enLigne ? "border-border bg-muted" : "border-transparent bg-sun text-sun-foreground",
      )}
    >
      {enLigne ? "En ligne" : "Hors ligne"}
    </span>
  );
}

/** Compte à plusieurs rôles : un seul est actif à la fois, à l'écran comme sur le serveur. */
function ChoixRoleActif({ compte, onChange }: { compte: Contexte; onChange: () => void }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const choisir = useServerFn(choisirRoleActif);
  const mutation = useMutation({
    mutationFn: (espace: Contexte["espaces"][number]) => choisir({
      data: { role: espace.role, etablissementId: espace.etablissementId },
    }),
    onSuccess: async (r, espace) => {
      if (!r.ok) return void toast.error(r.erreur);
      onChange();
      // Rien de ce que l'ancien espace a chargé ne doit rester affichable.
      await queryClient.cancelQueries();
      queryClient.clear();
      await router.navigate({ to: "/app/$onglet", params: { onglet: premierOnglet(espace.role) }, replace: true });
      await router.invalidate();
      const suffixe = espace.etablissementNom ? ` · ${espace.etablissementNom}` : "";
      toast.success(`Espace actif : ${LIBELLE_ROLE[espace.role]}${suffixe}.`);
    },
    onError: () => void toast.error("Le rôle n'a pas pu être changé."),
  });
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[13px] font-semibold text-muted-foreground">Changer d'espace</p>
      {compte.espaces.map((espace) => {
        const actif = espace.role === compte.role && espace.etablissementId === (compte.etablissement?.id ?? null);
        const libelle = espace.etablissementNom
          ? `${LIBELLE_ROLE[espace.role]} · ${espace.etablissementNom}`
          : LIBELLE_ROLE[espace.role];
        return (
          <Button
            key={`${espace.role}-${espace.etablissementId ?? "global"}`}
            variant={actif ? "secondary" : "outline"}
            className="justify-between"
            aria-pressed={actif}
            disabled={mutation.isPending || actif}
            onClick={() => mutation.mutate(espace)}
          >
            {libelle} {actif && <Check />}
          </Button>
        );
      })}
    </div>
  );
}

function MenuCompte({ compte }: { compte: Contexte }) {
  const [ouvert, setOuvert] = useState(false);
  const [vue, setVue] = useState<"menu" | "mdp">("menu");
  const installer = useInstallation();
  const deconnecter = useDeconnexion();
  const prenom = compte.nom.split(" ")[0] ?? compte.nom;

  function fermer() {
    setOuvert(false);
    setVue("menu");
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        aria-label={`Mon compte : ${compte.nom}`}
        className="flex max-w-[9rem] items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
      >
        <UserRound className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{prenom}</span>
      </button>
      <BottomSheet
        ouvert={ouvert}
        onFermer={fermer}
        titre={vue === "menu" ? "Mon compte" : "Changer le mot de passe"}
      >
        {vue === "menu" ? (
          <>
            <div className="flex flex-col gap-1 rounded-[14px] border border-border bg-muted p-3">
              <b className="text-base">{compte.nom}</b>
              <span className="text-sm text-muted-foreground tabular-nums">
                {formaterTelephone(compte.telephone)}
              </span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {compte.role && <Chip ton="info">{LIBELLE_ROLE[compte.role]}</Chip>}
                {compte.etablissement && <Chip>{compte.etablissement.nom}</Chip>}
              </div>
            </div>
            {compte.espaces.length > 1 && <ChoixRoleActif compte={compte} onChange={fermer} />}
            <Button variant="outline" onClick={() => setVue("mdp")}>
              Changer le mot de passe
            </Button>
            {installer && (
              <Button variant="outline" onClick={() => void installer()}>
                <Download /> Installer l'application
              </Button>
            )}
            <Button variant="destructive" onClick={() => void deconnecter()}>
              <LogOut /> Se déconnecter
            </Button>
          </>
        ) : (
          <MotDePasseForm telephone={compte.telephone} onTermine={fermer} />
        )}
      </BottomSheet>
    </>
  );
}

/** Onglets du rôle : barre du bas sur téléphone, menu latéral compact sur tablette, complet sur ordinateur. */
function BarreOnglets({ role }: { role: Role }) {
  return (
    <nav
      aria-label="Navigation principale"
      className={cn(
        "no-scrollbar flex flex-none overflow-x-auto border-t border-border bg-card pb-[env(safe-area-inset-bottom)]",
        "md:col-start-1 md:row-span-full md:row-start-1 md:min-h-0 md:flex-col md:gap-0.5 md:overflow-x-hidden md:overflow-y-auto md:border-t-0 md:bg-brand-deep md:px-1.5 md:pb-4 lg:px-3",
      )}
    >
      <div className="sticky top-0 z-10 -mx-1.5 mb-1 hidden shrink-0 items-center justify-center gap-2.5 bg-brand-deep py-3.5 md:flex lg:-mx-3 lg:mb-2 lg:justify-start lg:px-5 lg:py-4">
        <BrandMark className="size-8 rounded-[9px] ring-1 ring-white/25" />
        <Brand surSombre className="hidden text-[17px] text-white lg:inline" />
      </div>
      {ongletsDe(role).map((onglet) => {
        const Icone = ICONES[onglet.icone];
        return (
          <Link
            key={onglet.id}
            to="/app/$onglet"
            params={{ onglet: onglet.id }}
            className={cn(
              "flex min-w-[76px] flex-1 flex-col items-center gap-0.5 px-1.5 pt-2 pb-2.5 text-[11px] font-semibold transition-colors focus-visible:bg-muted focus-visible:outline-hidden",
              "md:min-w-0 md:flex-none md:gap-1 md:rounded-[10px] md:px-1 md:py-2 md:text-center lg:flex-row lg:gap-3 lg:px-3 lg:py-2.5 lg:text-left lg:text-sm md:focus-visible:bg-white/15 md:focus-visible:ring-2 md:focus-visible:ring-sun",
            )}
            activeProps={{ className: "text-brand md:bg-white/12 md:text-white md:[&_svg]:text-sun", "aria-current": "page" }}
            inactiveProps={{ className: "text-muted-foreground md:text-white/75 md:hover:bg-white/8 md:hover:text-white" }}
          >
            <Icone className="size-5" aria-hidden="true" />
            <span className="whitespace-nowrap md:leading-tight md:whitespace-normal lg:whitespace-nowrap">{onglet.libelle}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ compte, role, children }: { compte: Contexte; role: Role; children: ReactNode }) {
  const queryClient = useQueryClient();
  useEffect(() => garderCacheHorsLigne(queryClient), [queryClient]);
  return (
    <div className="mx-auto flex h-dvh w-full max-w-[440px] flex-col bg-card sm:border-x sm:border-border md:grid md:max-w-none md:grid-cols-[6rem_minmax(0,1fr)] md:grid-rows-[auto_auto_minmax(0,1fr)] md:border-x-0 lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <header className="flex-none border-b border-border px-3.5 py-2.5 md:col-start-2 md:row-start-1 md:flex md:items-center md:justify-between md:gap-4 md:px-6 md:py-3 lg:px-8">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 md:order-2 md:block md:shrink-0">
          <div className="flex min-w-0 items-center gap-2 md:hidden">
            <BrandMark className="size-7" />
            <Brand className="truncate text-[17px]" />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <BoutonTheme />
            <PastilleReseau />
            <MenuCompte compte={compte} />
          </div>
        </div>
        <p className="mt-1 truncate text-xs text-muted-foreground md:mt-0 md:min-w-0 md:text-sm">
          {compte.etablissement ? `${compte.etablissement.nom} · ` : ""}
          {LIBELLE_ROLE[role]}
          {compte.espaces.length > 1 && ` (${compte.espaces.length} espaces)`}
        </p>
      </header>
      <BandeauReseau key={role} userId={compte.userId} role={role} etablissementId={compte.etablissement?.id ?? null} />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-card px-3 pt-3 pb-6 md:col-start-2 md:row-start-3 md:bg-background md:px-6 md:pt-6 md:pb-10 lg:px-8">
        <div className="mx-auto flex w-full max-w-[72rem] flex-none flex-col gap-3 md:gap-4">
          {compte.baseAJour === false && (
            <p role="status" className="rounded-[14px] bg-warn-soft p-3 text-sm">
              La base de données attend une mise à jour. Certaines pages restent indisponibles : prévenez l'équipe technique de KIN SCHOOL.
            </p>
          )}
          {children}
        </div>
      </main>
      <BarreOnglets role={role} />
    </div>
  );
}
