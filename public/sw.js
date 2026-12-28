// Ouvre KIN SCHOOL sans réseau. Aucune donnée d'école n'est mise en cache ici :
// seulement les fichiers du programme et des pages vides, sans nom ni note.
const CACHE = "kin-school-v1";
const MAX_FICHIERS = 200;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(["/hors-ligne.html", "/favicon.svg", "/icones/icone-192.png", "/manifest.webmanifest"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((noms) => Promise.all(noms.filter((n) => n.startsWith("kin-school-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function garder(requete, reponse) {
  const cache = await caches.open(CACHE);
  await cache.put(requete, reponse);
  const fichiers = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith("/assets/"));
  await Promise.all(fichiers.slice(0, Math.max(0, fichiers.length - MAX_FICHIERS)).map((r) => cache.delete(r)));
}

self.addEventListener("message", (e) => {
  if (e.data?.type !== "garder") return;
  const autorise = (u) => new URL(u).origin === self.location.origin && /^\/(assets|app)\//.test(new URL(u).pathname);
  e.waitUntil(Promise.all([...(e.data.urls ?? []), ...(e.data.page ?? [])].filter(autorise).map(async (u) => {
    if (await caches.match(u)) return;
    const r = await fetch(u);
    if (r.ok && !r.redirected) await garder(u, r);
  })));
});

/** Page de l'espace connecté : réseau d'abord, sinon la copie, sinon une autre page déjà ouverte. */
async function page(requete) {
  const { pathname, origin } = new URL(requete.url);
  const espace = pathname === "/app" || pathname.startsWith("/app/");
  try {
    const r = await fetch(requete);
    if (pathname.startsWith("/app/") && r.ok && !r.redirected) await garder(origin + pathname, r.clone());
    return r;
  } catch {
    if (espace) {
      const copie = await caches.match(origin + pathname);
      if (copie) return copie;
      const cache = await caches.open(CACHE);
      const autre = (await cache.keys()).find((x) => new URL(x.url).pathname.startsWith("/app/"));
      if (autre) return Response.redirect(autre.url, 302);
    }
    return caches.match("/hors-ligne.html");
  }
}

async function fichier(requete) {
  const copie = await caches.match(requete);
  if (copie) return copie;
  const r = await fetch(requete);
  if (r.ok) await garder(requete, r.clone());
  return r;
}

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") return e.respondWith(page(request));
  // Les noms de ces fichiers changent à chaque version : une copie n'est jamais périmée.
  if (url.pathname.startsWith("/assets/")) return e.respondWith(fichier(request));
  if (/^\/(icones\/|favicon\.svg$|manifest\.webmanifest$)/.test(url.pathname)) {
    e.respondWith(fetch(request).catch(() => caches.match(request)));
  }
});
