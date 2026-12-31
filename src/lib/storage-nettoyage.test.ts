import { describe, expect, it, vi } from "vitest";

import { retirerObjetsStorage } from "./storage-nettoyage";

describe("retirerObjetsStorage", () => {
  const tenant = "10000000-0000-4000-8000-000000000001";

  it("supprime les chemins appartenant au tenant", async () => {
    const retirer = vi.fn(async (_liste: string[]) => ({ error: null }));

    await expect(
      retirerObjetsStorage(tenant, [`${tenant}/photos/test.jpg`], retirer),
    ).resolves.toBeUndefined();

    expect(retirer).toHaveBeenCalledWith([`${tenant}/photos/test.jpg`]);
  });

  it("refuse un chemin d'un autre tenant avant tout appel Storage", async () => {
    const retirer = vi.fn(async (_liste: string[]) => ({ error: null }));

    await expect(
      retirerObjetsStorage(tenant, ["10000000-0000-4000-8000-000000000002/photos/test.jpg"], retirer),
    ).rejects.toThrow("ne correspond pas à l'établissement");

    expect(retirer).not.toHaveBeenCalled();
  });

  it("propage une erreur Storage pour préserver la référence en base", async () => {
    const retirer = vi.fn(async (_liste: string[]) => ({ error: { message: "Storage indisponible" } }));

    await expect(
      retirerObjetsStorage(tenant, [`${tenant}/photos/test.jpg`], retirer),
    ).rejects.toThrow("Storage indisponible");
  });

  it("ignore une liste vide sans contacter Storage", async () => {
    const retirer = vi.fn(async (_liste: string[]) => ({ error: null }));

    await expect(retirerObjetsStorage(tenant, [null, undefined, ""], retirer)).resolves.toBeUndefined();
    expect(retirer).not.toHaveBeenCalled();
  });
});
