import { describe, expect, it } from "vitest";

import { refusPlafond } from "@/lib/offres";
import { masquerTelephone } from "@/lib/telephone";

describe("Plafonds des offres", () => {
  it("permet d'atteindre la limite, pas de la dépasser", () => {
    expect(refusPlafond({ code: "eleves_actifs", utilise: 399, limite: 400 })).toBeNull();
    expect(refusPlafond({ code: "eleves_actifs", utilise: 400, limite: 400 })).toContain("400 élèves actifs");
  });
  it("accorde le singulier et ignore une offre sans limite", () => {
    expect(refusPlafond({ code: "classes_actives", utilise: 1, limite: 1 })).toContain("1 classe active.");
    expect(refusPlafond({ code: "recus_mois", utilise: 5, limite: 5 })).toContain("5 reçus ce mois-ci");
    expect(refusPlafond({ code: "recus_mois", utilise: 9999, limite: null })).toBeNull();
  });
});

describe("Masquage des numéros", () => {
  it("ne laisse voir que l'opérateur et les deux derniers chiffres", () => {
    expect(masquerTelephone("+243812345678")).toBe("+243 812 ••• •78");
    expect(masquerTelephone("+33612345678")).not.toContain("345");
  });
});
