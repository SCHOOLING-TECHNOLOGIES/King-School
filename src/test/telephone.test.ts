import { describe, expect, it } from "vitest";

import { identifiantInterne, normaliserTelephone } from "@/lib/telephone";

describe("Numéro de téléphone comme identifiant", () => {
  it("ramène les écritures d'un même numéro RDC au même identifiant", () => {
    const attendu = "+243812345678";
    expect(normaliserTelephone("081 234 5678")).toBe(attendu);
    expect(normaliserTelephone("812345678")).toBe(attendu);
    expect(normaliserTelephone("+243 812 345 678")).toBe(attendu);
    expect(normaliserTelephone("00243812345678")).toBe(attendu);
    expect(normaliserTelephone("243-812-345-678")).toBe(attendu);
  });

  it("refuse une saisie qui n'est pas un numéro", () => {
    expect(normaliserTelephone("")).toBeNull();
    expect(normaliserTelephone("abc")).toBeNull();
    expect(normaliserTelephone("12345")).toBeNull();
  });

  it("dérive un identifiant interne stable du numéro", () => {
    expect(identifiantInterne("+243812345678")).toBe("243812345678@tel.scolink.local");
  });
});
