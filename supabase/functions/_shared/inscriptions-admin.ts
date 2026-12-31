
export type RoleInscriptionAdmin = "dir" | "direction" | "admin";

export type ActionInscriptionAdmin =
  | "list"
  | "read"
  | "accept"
  | "refuse"
  | "services"
  | "create-results-code";

export function uuidValide(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function autoriserActionInscriptionAdmin(
  role: string,
  action: string,
): boolean {
  if (["list", "read", "accept", "refuse"].includes(action)) {
    return ["dir", "direction", "admin"].includes(role);
  }
  if (action === "services") return role === "dir";
  if (action === "create-results-code") return ["dir", "direction"].includes(role);
  return false;
}

export function codeResultatsAleatoire(random: Uint8Array): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "";
  for (const byte of random) {
    if (byte < 256 - (256 % alphabet.length)) code += alphabet[byte % alphabet.length];
    if (code.length === 10) break;
  }
  if (code.length !== 10) throw new Error("Insufficient random bytes");
  return code.slice(0, 5) + "-" + code.slice(5);
}

export function identiteEcole(identite: string): string {
  return identite
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}
