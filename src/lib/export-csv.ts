type Cellule = string | number | null | undefined;

function cellule(valeur: Cellule): string {
  if (valeur === null || valeur === undefined) return "";
  if (typeof valeur === "number") return String(valeur).replace(".", ",");
  // Un texte saisi qui commence par = + - @ serait exécuté comme formule par un tableur.
  const texte = /^[=+\-@\t\r]/.test(valeur) ? `'${valeur}` : valeur;
  return /[";\r\n]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
}

/** Fichier CSV lisible par Excel en français : point-virgule, virgule décimale, accents préservés. */
export function versCsv(entetes: readonly string[], lignes: readonly (readonly Cellule[])[]): string {
  return `\uFEFF${[entetes, ...lignes].map((l) => l.map(cellule).join(";")).join("\r\n")}\r\n`;
}

/** Propose le fichier à l'enregistrement. Rien n'est envoyé sur Internet. */
export function telechargerCsv(nom: string, entetes: readonly string[], lignes: readonly (readonly Cellule[])[]): void {
  const url = URL.createObjectURL(new Blob([versCsv(entetes, lignes)], { type: "text/csv;charset=utf-8" }));
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = `${nom}-${new Date().toISOString().slice(0, 10)}.csv`;
  lien.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
