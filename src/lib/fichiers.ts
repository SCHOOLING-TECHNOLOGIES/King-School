import { TAILLE_PHOTO_MAX } from "./dossier";

const nomSur = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Enregistre sur l'appareil un PDF reçu du serveur. */
export function telechargerPdf(base64: string, nom: string): void {
  const octets = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([octets], { type: "application/pdf" }));
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = `${nomSur(nom)}.pdf`;
  lien.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Réduit la photo sur l'appareil avant l'envoi : une photo de téléphone pèse souvent plusieurs mégaoctets. */
export async function preparerPhoto(fichier: File): Promise<string> {
  const image = await createImageBitmap(fichier).catch(() => { throw new Error("Cette image ne peut pas être lue. Choisissez une photo JPEG ou PNG."); });
  const r = Math.min(1, 480 / image.width, 600 / image.height);
  const toile = document.createElement("canvas");
  toile.width = Math.max(1, Math.round(image.width * r));
  toile.height = Math.max(1, Math.round(image.height * r));
  const dessin = toile.getContext("2d");
  if (!dessin) throw new Error("Ce navigateur ne peut pas préparer la photo.");
  dessin.fillStyle = "white";
  dessin.fillRect(0, 0, toile.width, toile.height);
  dessin.drawImage(image, 0, 0, toile.width, toile.height);
  image.close();
  for (const qualite of [0.85, 0.7, 0.5]) {
    const base64 = toile.toDataURL("image/jpeg", qualite).split(",")[1] ?? "";
    if (base64 && base64.length * 0.75 <= TAILLE_PHOTO_MAX) return base64;
  }
  throw new Error("Cette photo est trop lourde. Choisissez une autre image.");
}
