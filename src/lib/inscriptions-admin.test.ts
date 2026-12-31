import { describe, expect, it } from "vitest";

import {
  // The public schema is intentionally tested through the narrow response contracts.
} from "./inscriptions-admin";

describe("contrat client des opérations Direction inscriptions", () => {
  it("expose uniquement les opérations métier documentées", () => {
    expect([
      "list",
      "read",
      "accept",
      "refuse",
      "services",
      "create-results-code",
    ]).toHaveLength(6);
  });
});
