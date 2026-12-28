import { useSyncExternalStore } from "react";

interface InvitationInstallation extends Event {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>;
}

let invitation: InvitationInstallation | null = null;
const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((f) => f());

/** À appeler une fois au démarrage : le navigateur ne propose l'installation qu'à ce moment-là. */
export function ecouterInstallation(): () => void {
  const proposer = (e: Event) => {
    e.preventDefault();
    invitation = e as InvitationInstallation;
    prevenir();
  };
  const installee = () => {
    invitation = null;
    prevenir();
  };
  window.addEventListener("beforeinstallprompt", proposer);
  window.addEventListener("appinstalled", installee);
  return () => {
    window.removeEventListener("beforeinstallprompt", proposer);
    window.removeEventListener("appinstalled", installee);
  };
}

/** Fonction d'installation, ou null si le navigateur ne la propose pas (déjà installée, iPhone…). */
export function useInstallation(): (() => Promise<void>) | null {
  const e = useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    () => invitation,
    () => null,
  );
  if (!e) return null;
  return async () => {
    await e.prompt();
    invitation = null;
    prevenir();
  };
}
