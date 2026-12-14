import { Link } from "@tanstack/react-router";
import { LogOut, Moon, Sun, UserRound, WifiOff } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useDeconnexion } from "@/hooks/use-deconnexion";
import { useEnLigne } from "@/hooks/use-en-ligne";
import { useTheme } from "@/hooks/use-theme";
import type { Contexte } from "@/lib/comptes.functions";
import { LIBELLE_ROLE, ongletsDe, type Role } from "@/lib/roles";
import { formaterTelephone } from "@/lib/telephone";
import { cn } from "@/lib/utils";

import { BottomSheet } from "./bottom-sheet";
import { Brand, BrandMark } from "./brand";
import { Chip } from "./chip";
import { ICONES } from "./icones";
import { MotDePasseForm } from "./mot-de-passe-form";

/** Colonne « téléphone » : toute l'application tient dans 440 px, centrée sur grand écran. */
export function Colonne({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "mx-auto flex h-dvh w-full max-w-[440px] flex-col bg-card sm:border-x sm:border-border",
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

function MenuCompte({ compte }: { compte: Contexte }) {
  const [ouvert, setOuvert] = useState(false);
  const [vue, setVue] = useState<"menu" | "mdp">("menu");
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
            <Button variant="outline" onClick={() => setVue("mdp")}>
              Changer le mot de passe
            </Button>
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

function BarreOnglets({ role }: { role: Role }) {
  return (
    <nav
      aria-label="Navigation principale"
      className="no-scrollbar flex flex-none overflow-x-auto border-t border-border bg-card pb-[env(safe-area-inset-bottom)]"
    >
      {ongletsDe(role).map((onglet) => {
        const Icone = ICONES[onglet.icone];
        return (
          <Link
            key={onglet.id}
            to="/app/$onglet"
            params={{ onglet: onglet.id }}
            className="flex min-w-[76px] flex-1 flex-col items-center gap-0.5 px-1.5 pt-2 pb-2.5 text-[11px] font-semibold transition-colors focus-visible:bg-muted focus-visible:outline-hidden"
            activeProps={{ className: "text-brand", "aria-current": "page" }}
            inactiveProps={{ className: "text-muted-foreground" }}
          >
            <Icone className="size-5" aria-hidden="true" />
            <span className="whitespace-nowrap">{onglet.libelle}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ compte, role, children }: { compte: Contexte; role: Role; children: ReactNode }) {
  const enLigne = useEnLigne();
  return (
    <Colonne>
      <header className="flex-none border-b border-border px-3.5 py-2.5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <BrandMark className="size-7" />
            <Brand className="truncate text-[17px]" />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <BoutonTheme />
            <PastilleReseau />
            <MenuCompte compte={compte} />
          </div>
        </div>
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {compte.etablissement ? `${compte.etablissement.nom} · ` : ""}
          {LIBELLE_ROLE[role]}
        </p>
      </header>
      {!enLigne && (
        <div className="flex flex-none items-center gap-2 bg-sun px-3.5 py-1.5 text-[13px] text-sun-foreground">
          <WifiOff className="size-4 shrink-0" aria-hidden="true" />
          <span>Hors ligne : reconnectez-vous à Internet pour enregistrer.</span>
        </div>
      )}
      <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-card px-3 pt-3 pb-6">
        {children}
      </main>
      <BarreOnglets role={role} />
    </Colonne>
  );
}
