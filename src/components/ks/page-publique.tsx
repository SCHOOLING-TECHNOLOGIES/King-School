import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

import { BoutonTheme, Colonne } from "./app-shell";
import { Brand, BrandMark } from "./brand";

/** Page ouverte sans compte : colonne sur téléphone, panneau de marque à gauche à partir de 600 px. */
export function PagePublique({ titre, resume, aside, children }: { titre: string; resume: string; aside: ReactNode; children: ReactNode }) {
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[minmax(0,2fr)_minmax(0,5fr)] lg:grid-cols-[minmax(0,3fr)_minmax(0,6fr)]">
      <aside className="hidden flex-col justify-between gap-8 overflow-x-hidden overflow-y-auto bg-brand-deep p-6 text-white md:flex md:h-dvh lg:p-12">
        <Link to="/" className="flex items-center gap-2.5 self-start rounded-lg focus-visible:ring-2 focus-visible:ring-sun focus-visible:outline-hidden">
          <BrandMark className="size-10 rounded-[10px] ring-1 ring-white/25" />
          <Brand surSombre />
        </Link>
        <div className="text-white/85">{aside}</div>
        <p className="text-sm text-white/75">Une solution SCHOOLING TECHNOLOGIES</p>
      </aside>
      <div className="md:h-dvh md:overflow-y-auto">
      <Colonne className="overflow-y-auto md:my-0 md:h-auto md:max-h-none md:max-w-[720px] md:overflow-visible md:rounded-none md:border-0 md:bg-transparent">
        <header className="flex items-center justify-between px-4 pt-4 md:px-6 md:pt-5">
          <Link to="/" className="flex min-h-9 items-center gap-1.5 rounded-lg text-sm font-semibold text-brand focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden">
            <ArrowLeft className="size-4" aria-hidden="true" /> Accueil
          </Link>
          <BoutonTheme />
        </header>
        <main className="flex flex-col gap-4 px-4 pt-5 pb-10 md:px-6">
          <div className="flex flex-col gap-1">
            <h1 className="text-[1.75rem] leading-tight">{titre}</h1>
            <p className="text-sm text-muted-foreground">{resume}</p>
          </div>
          {children}
        </main>
      </Colonne>
      </div>
    </div>
  );
}

export function Alerte({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">{children}</p>;
}
