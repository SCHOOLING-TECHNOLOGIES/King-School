import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ChoixRoles } from "@/components/comptes/choix-roles";

describe("Personnalisation des espaces et des rôles", () => {
  it("affiche le libellé produit et permet d'ajouter Parent à un compte professionnel", () => {
    const onChange = vi.fn();

    render(<ChoixRoles roles={["prof"]} onChange={onChange} />);

    expect(
      screen.getByText("Personnaliser les espaces et les rôles"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Parent" }));

    expect(onChange).toHaveBeenCalledWith(["prof", "parent"]);
  });

  it("permet de retirer Parent sans supprimer le rôle professionnel", () => {
    const onChange = vi.fn();

    render(<ChoixRoles roles={["prof", "parent"]} onChange={onChange} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Parent" }));

    expect(onChange).toHaveBeenCalledWith(["prof"]);
  });
});
