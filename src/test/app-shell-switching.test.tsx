import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "@/components/ks/app-shell";
import type { Contexte } from "@/lib/comptes.functions";

const mocks = vi.hoisted(() => ({
  choisir: vi.fn(),
  navigate: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: () => mocks.choisir,
  };
});

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({
      children,
      params,
    }: {
      children: React.ReactNode;
      params?: { onglet?: string };
    }) =>
      React.createElement("a", { href: "/app/" + (params?.onglet ?? "") }, children),
    useRouter: () => ({
      navigate: mocks.navigate,
      invalidate: mocks.invalidate,
    }),
  };
});

vi.mock("@/hooks/use-deconnexion", () => ({
  useDeconnexion: () => vi.fn(),
}));
vi.mock("@/hooks/use-en-ligne", () => ({
  useEnLigne: () => true,
}));
vi.mock("@/hooks/use-installation", () => ({
  useInstallation: () => null,
}));
vi.mock("@/hooks/use-theme", () => ({
  useTheme: () => ({ sombre: false, basculer: vi.fn() }),
}));
vi.mock("@/lib/cache-hors-ligne", () => ({
  garderCacheHorsLigne: () => () => {},
}));
vi.mock("@/components/ks/bandeau-reseau", () => ({
  BandeauReseau: () => null,
}));
vi.mock("@/components/ks/bottom-sheet", async () => {
  const React = await import("react");
  return {
    BottomSheet: ({
      ouvert,
      titre,
      children,
    }: {
      ouvert: boolean;
      titre: string;
      children: React.ReactNode;
    }) =>
      ouvert
        ? React.createElement("section", { "aria-label": titre }, children)
        : null,
  };
});
vi.mock("@/components/ks/brand", () => ({
  Brand: () => null,
  BrandMark: () => null,
}));
vi.mock("@/components/ks/chip", async () => {
  const React = await import("react");
  return {
    Chip: ({ children }: { children: React.ReactNode }) =>
      React.createElement("span", null, children),
  };
});
vi.mock("@/components/ks/icones", () => ({
  ICONES: new Proxy(
    {},
    { get: () => () => null },
  ),
}));
vi.mock("@/components/ks/mot-de-passe-form", () => ({
  MotDePasseForm: () => null,
}));

const compte: Contexte = {
  userId: "personne-test",
  statut: "actif",
  nom: "Amina Exemple",
  telephone: "+243800000000",
  role: "prof",
  roles: ["prof", "parent"],
  espaces: [
    { role: "prof", etablissementId: "ecole-a", etablissementNom: "École A" },
    { role: "parent", etablissementId: "ecole-a", etablissementNom: "École A" },
    { role: "parent", etablissementId: "ecole-b", etablissementNom: "École B" },
  ],
  doitChangerMdp: false,
  etablissement: {
    id: "ecole-a",
    nom: "École A",
    ville: "Kinshasa",
    anneeScolaire: "2026-2027",
  },
};

describe("Changement d'espace depuis Mon compte", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.choisir.mockResolvedValue({ ok: true });
    mocks.navigate.mockResolvedValue(undefined);
    mocks.invalidate.mockResolvedValue(undefined);
  });

  it("bascule vers Parent dans une autre école avec validation rôle + établissement", async () => {
    const queryClient = new QueryClient();
    const annulerRequetes = vi.spyOn(queryClient, "cancelQueries");
    const viderCache = vi.spyOn(queryClient, "clear");

    render(
      <QueryClientProvider client={queryClient}>
        <AppShell compte={compte} role="prof">
          <div>Zone professionnelle</div>
        </AppShell>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Mon compte : Amina Exemple" }));

    expect(await screen.findByText("Changer d'espace")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Enseignant · École A/ }),
    ).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: /Parent · École B/ }));

    await waitFor(() => {
      expect(mocks.choisir).toHaveBeenCalledWith({
        data: { role: "parent", etablissementId: "ecole-b" },
      });
    });
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
    expect(annulerRequetes).toHaveBeenCalled();
    expect(viderCache).toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/app/$onglet",
      params: { onglet: "accueil" },
      replace: true,
    });
    expect(mocks.invalidate).toHaveBeenCalled();
  });
});
