// Le numéro de téléphone est l'identifiant de connexion. Le service de comptes exige une
// adresse : on en dérive une, interne et invisible, à partir du numéro normalisé.
const DOMAINE_INTERNE = "tel.scolink.local";

/** Normalise une saisie en format international (+243…). Renvoie null si le numéro est invalide. */
export function normaliserTelephone(saisie: string): string | null {
  const brut = saisie.trim();
  let chiffres = brut.replace(/\D/g, "");
  if (!chiffres) return null;
  if (brut.startsWith("+")) {
    // déjà international
  } else if (chiffres.startsWith("00")) {
    chiffres = chiffres.slice(2);
  } else if (chiffres.startsWith("0") && chiffres.length === 10) {
    chiffres = `243${chiffres.slice(1)}`; // numéro local RDC : 081 234 5678
  } else if (chiffres.length === 9) {
    chiffres = `243${chiffres}`; // numéro RDC sans le 0 initial
  }
  if (!/^[1-9]\d{7,14}$/.test(chiffres)) return null;
  return `+${chiffres}`;
}

export function identifiantInterne(telephone: string): string {
  return `${telephone.replace(/\D/g, "")}@${DOMAINE_INTERNE}`;
}

/** +243812345678 -> +243 812 ••• •78. Suffit pour reconnaître un compte sans divulguer son numéro. */
export function masquerTelephone(telephone: string): string {
  const chiffres = telephone.replace(/\D/g, "");
  if (chiffres.startsWith("243") && chiffres.length === 12) {
    return `+243 ${chiffres.slice(3, 6)} ••• •${chiffres.slice(-2)}`;
  }
  return `+${chiffres.slice(0, 3)} ••• •${chiffres.slice(-2)}`;
}

/** +243812345678 -> +243 812 345 678 */
export function formaterTelephone(telephone: string): string {
  const chiffres = telephone.replace(/\D/g, "");
  if (chiffres.startsWith("243") && chiffres.length === 12) {
    return `+243 ${chiffres.slice(3, 6)} ${chiffres.slice(6, 9)} ${chiffres.slice(9)}`;
  }
  return `+${chiffres}`;
}
