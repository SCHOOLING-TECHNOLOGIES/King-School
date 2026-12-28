/** Enregistre public/sw.js en production, hors aperçu intégré dans une autre page. */
export async function enregistrerServiceWorker(): Promise<void> {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator) || window.top !== window) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
    const { active } = await navigator.serviceWorker.ready;
    // Les fichiers de la première visite ont été chargés avant que le service worker n'existe.
    const urls = performance.getEntriesByType("resource").map((r) => r.name)
      .filter((u) => u.startsWith(`${location.origin}/assets/`));
    const page = location.pathname.startsWith("/app/") ? [location.origin + location.pathname] : [];
    active?.postMessage({ type: "garder", urls: [...new Set(urls)], page });
  } catch {
    // Sans service worker, l'application fonctionne normalement tant qu'il y a du réseau.
  }
}
