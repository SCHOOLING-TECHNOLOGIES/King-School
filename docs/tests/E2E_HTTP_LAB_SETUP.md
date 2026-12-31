# Recette E2E HTTP — Supabase Security Lab

## But

Exécuter les handlers applicatifs réels de King School avec un navigateur Chromium contre l'application lancée dans GitHub Actions et le projet Supabase **King School Security Lab**. La recette couvre le dépôt public, le suivi, l'accès de la Direction, le refus, l'acceptation, le code de résultats et les octets du bucket privé.

## Préparation protégée

Créer l'environnement GitHub `king-school-lab-e2e` dans **Settings → Environments** et y définir uniquement les secrets suivants, depuis le projet Lab `rwlauafxswyuxwortzeo` :

- `SUPABASE_URL` — doit être exactement `https://rwlauafxswyuxwortzeo.supabase.co`.
- `SUPABASE_PUBLISHABLE_KEY` — clé publique du Lab.
- `SUPABASE_SERVICE_ROLE_KEY` — clé serveur du Lab, réservée à l'environnement GitHub et au runtime serveur.

Ne jamais copier la clé serveur dans le dépôt, une variable `VITE_*`, un fichier d'environnement versionné, un artefact ou une conversation. L'environnement est volontairement distinct de Production. Aucun secret de Production ne doit être ajouté.

Tant que l'un des trois secrets manque, le job E2E reste explicitement **skipped**. Le précontrôle affiche uniquement le nom des variables manquantes, jamais leur contenu.

## Exécution

Le workflow `.github/workflows/e2e-http-lab.yml` s'exécute sur push de cette branche ou par déclenchement manuel. Il installe l'application, Bun, Playwright 1.66.1 et Chromium, démarre le serveur local, puis lance `scripts/e2e-http-inscriptions.mjs`.

La recette crée deux comptes Direction temporaires, active temporairement les services publics de l'école Lab A, envoie deux demandes avec photos JPEG synthétiques, teste le suivi code/date, la lecture de l'école A, l'isolation contre l'école B, le refus et la suppression réelle d'une photo, l'acceptation, le matricule, le PDF dans Storage et la consultation publique des résultats.

## Nettoyage et sécurité

- Chaque exécution utilise un identifiant aléatoire `KS-E2E-<12 caractères hexadécimaux>`.
- Les deux écoles Lab sont codées en dur ; le script refuse toute URL Supabase qui n'est pas celle du Security Lab.
- Les fichiers, demandes, élèves, documents, codes de résultats, entrées de limitation, écritures d'audit de recette et comptes temporaires sont supprimés à la fin.
- Les indicateurs publics de l'école A sont rétablis à leur état initial.
- Le rapport n'enregistre ni mot de passe, ni jeton, ni code personnel, ni corps de requête HTTP. Le rapport d'exécution est conservé comme artefact GitHub pendant 14 jours.
- Le SQL d'assistance de nettoyage est conservé dans `supabase/migrations-lab/`, hors des migrations déployables.

## Statut

Le script et le workflow sont versionnés. La validation HTTP réelle ne peut être déclarée réussie que lorsqu'un run a été exécuté avec les trois secrets du Lab et que le rapport montre les parcours attendus ainsi que le nettoyage vérifié.
