import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ParentAccueilPanel } from "@/components/dashboard/parent-accueil-panel";
import { listerEleves } from "@/lib/scolarite.functions";
import type { Contexte } from "@/lib/comptes.functions";

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ children, params }: { children: React.ReactNode; params?: { onglet?: string } }) =>
      React.createElement("a", { href: "/app/" + (params?.onglet ?? "") }, children),
  };
});

vi.mock("@/lib/scolarite.functions", () => ({
  listerEleves: vi.fn(),
}));

const compte: Contexte = {
  userId: "parent-test",
  statut: "actif",
  nom: "Amina Exemple",
  telephone: "+243800000000",
  role: "parent",
  roles: ["parent"],
  espaces: [{ role: "parent", etablissementId: "ecole-a", etablissementNom: "École A" }],
  doitChangerMdp: false,
  etablissement: {
    id: "ecole-a",
    nom: "École A",
    ville: "Kinshasa",
    anneeScolaire: "2026-2027",
  },
};

const enfants = Array.from({ length: 6 }, (_, index) => ({
  id: "enfant-" + (index + 1),
  nom: "Nom" + (index + 1),
  postnom: "Test",
  prenom: "Enfant",
  matricule: "KS-00" + (index + 1),
  classe: "6e primaire",
  archive: false,
}));

function afficherPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ParentAccueilPanel compte={compte} />
    </QueryClientProvider>,
  );
}

describe("Accueil Parent", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("affiche tous les enfants liés, sans plafond de cinq", async () => {
    vi.mocked(listerEleves).mockResolvedValue(
      enfants as unknown as Awaited<ReturnType<typeof listerEleves>>,
    );

    afficherPanel();

    expect(await screen.findByText("Nom6 Test Enfant")).toBeInTheDocument();
    expect(screen.getByText("6", { selector: "span" })).toBeInTheDocument();
    expect(screen.getAllByText(/6e primaire/)).toHaveLength(6);
    expect(
      screen.getByRole("link", { name: "Consulter les résultats publiés" }),
    ).toHaveAttribute("href", "/app/resultats");
  });

  it("explique au parent comment procéder lorsqu'aucun enfant n'est rattaché", async () => {
    vi.mocked(listerEleves).mockResolvedValue([]);

    afficherPanel();

    expect(
      await screen.findByText(/Aucun enfant n'est encore rattaché à ce compte/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Consulter les résultats publiés" }),
    ).not.toBeInTheDocument();
  });

  it("signale proprement l'échec de chargement des enfants", async () => {
    vi.mocked(listerEleves).mockRejectedValue(new Error("Erreur de test"));

    afficherPanel();

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent("Les enfants liés à ce compte n'ont pas pu être chargés.");
  });
});
