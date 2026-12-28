import { describe, expect, it } from "vitest";

import { baseAncienne } from "@/lib/base-a-jour";

describe("Base en retard sur l'application", () => {
  it("reconnaît une table, une colonne ou une fonction absente", () => {
    for (const code of ["42P01", "42703", "PGRST202", "PGRST204", "PGRST205"]) {
      expect(baseAncienne({ code, message: "absent" })).toBe(true);
    }
    expect(baseAncienne({ code: "22P02", message: 'invalid input value for enum app_role: "admin"' })).toBe(true);
    expect(baseAncienne({ message: "Bucket not found" })).toBe(true);
  });
  it("ne cache pas les autres erreurs", () => {
    expect(baseAncienne({ code: "42501", message: "permission denied" })).toBe(false);
    expect(baseAncienne({ code: "22P02", message: "invalid input syntax for type uuid" })).toBe(false);
    expect(baseAncienne(new Error("fetch failed"))).toBe(false);
    expect(baseAncienne(null)).toBe(false);
  });
});
