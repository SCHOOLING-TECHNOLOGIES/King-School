import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCheck, FileText, Wallet } from "lucide-react";

import { BoutonTheme, Colonne } from "@/components/ks/app-shell";
import { Brand, BrandMark } from "@/components/ks/brand";
import { Button } from "@/components/ui/button";

const TITRE = "KIN SCHOOL — La gestion scolaire, simplement et intelligemment";
const DESCRIPTION =
  "Plateforme de gestion scolaire pour les établissements de la RDC : élèves, notes, présences, discipline et frais scolaires en USD et CDF.";

// La page d'accueil ne déclare pas d'og:image : l'hébergement fournit l'aperçu du projet.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITRE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITRE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Accueil,
});

const POINTS = [
  { icone: FileText, titre: "Notes et bulletins", texte: "Moyennes pondérées, rang et suivi par les parents." },
  { icone: CheckCheck, titre: "Présences et discipline", texte: "Appel en un clic, justificatifs et convocations." },
  { icone: Wallet, titre: "Frais scolaires", texte: "Paiements en USD et CDF, reçus et soldes." },
];

function Accueil() {
  return (
    <Colonne className="overflow-y-auto">
      <section className="relative flex flex-col gap-6 overflow-hidden bg-linear-to-br from-primary to-brand-deep px-5 pt-5 pb-9 text-primary-foreground">
        <div
          aria-hidden="true"
          className="absolute -top-16 -right-16 size-56 rounded-full bg-sun/20 blur-2xl"
        />
        <div className="relative flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BrandMark className="size-9 rounded-xl ring-1 ring-white/25" />
            <Brand surSombre className="text-lg" />
          </div>
          <BoutonTheme />
        </div>
        <div className="relative flex flex-col gap-3">
          <p className="text-xs font-bold tracking-[0.12em] text-sun uppercase">
            Écoles de la RDC
          </p>
          <h1 className="text-[2.1rem] leading-[1.05]">
            La gestion scolaire, simplement et intelligemment.
          </h1>
          <p className="text-[15px] text-primary-foreground/80">
            Direction, professeurs, caisse, surveillants et parents : chacun voit ce qui le concerne, depuis
            son téléphone.
          </p>
        </div>
        <Button asChild variant="sun" size="lg" className="relative">
          <Link to="/auth">Se connecter</Link>
        </Button>
      </section>

      <section className="flex flex-col gap-2.5 px-4 py-5">
        {POINTS.map(({ icone: Icone, titre, texte }) => (
          <div
            key={titre}
            className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-[14px] border border-border bg-card p-3 shadow-card"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-info-soft text-info">
              <Icone className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base">{titre}</h2>
              <p className="text-[13px] text-muted-foreground">{texte}</p>
            </div>
          </div>
        ))}
      </section>

      <footer className="mt-auto px-4 pb-6 text-center text-xs text-muted-foreground">
        Une solution <b className="text-foreground">SCHOOLING TECHNOLOGIES</b>
      </footer>
    </Colonne>
  );
}
