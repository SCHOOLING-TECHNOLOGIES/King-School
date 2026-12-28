# Sauvegarde de reprise Kin School

Date : 28 décembre 2026

## Contenu du paquet

- Clone local `KIN-SCHOOL` complet avec son dossier `.git`, ses changements staged/unstaged/non suivis, son stash et les références distantes récupérées.
- Cahier des charges V2.0, audits Claude et local, texte architecture comptes/espaces/notifications, roadmap consolidée au format Markdown, Word et PDF.
- Cinq documents de référence fournis par le propriétaire et le PDF d’audit Claude.
- Fichiers source de schéma/migrations Drizzle et Supabase dans le clone.
- Inventaire CSV des tables/colonnes repérées dans les migrations locales (à distinguer du schéma Supabase distant).

Les répertoires `node_modules`, `.output`, `.wrangler`, `.turbo` et fichiers `.env`/secrets sont exclus. Réinstaller les dépendances avec `bun install --frozen-lockfile` après extraction.

## État Git observé

- Dépôt local : `C:\Users\lesen\Documents\Projet EdTech\kin-school-app\KIN-SCHOOL`
- Branche locale : `main`
- HEAD local : `2172ac3` — `chore: connect Schoolink School to Supabase`
- `origin/main` récupéré : `cc439ee` — `Add files via upload`
- `origin/travail-local` récupéré : `1e1b619` — `Prévenir quand la base n'est pas à jour et permettre le retour en arrière`
- Le local et ces branches distantes n’ont pas de base Git commune détectée; ne pas lancer `pull`, fusion ou réécriture automatique. Comparer les arbres et décider du dépôt canonique avant intégration.
- Nombreux changements locaux staged, unstaged et non suivis présents avant cette sauvegarde. Ils sont inclus et n’ont pas été réinitialisés.

## Supabase

Périmètre demandé : schéma et migrations seulement, aucun CSV de données d’élèves/parents.

Le CLI Supabase n’est pas disponible dans l’environnement et le schéma distant n’a pas été exporté. Le paquet contient les migrations locales et un inventaire dérivé de ces fichiers uniquement; il ne prouve pas l’état appliqué dans le projet Supabase. Après restauration sur l’autre machine, connecter l’environnement Lovable/Supabase autorisé et exporter le schéma distant avant toute migration. Ne pas joindre de vraies données personnelles.

## Vérifications connues du clone

- `bun run test` : 24 tests réussis sur 7 fichiers.
- `bun run build` : réussi.
- `bun run lint` : échec avec 3 750 diagnostics, principalement Prettier et CRLF/LF. Aucun correctif global automatique n’a été lancé.
- Aucun commit, push, déploiement ou changement de base distante n’a été effectué par la préparation de ce paquet.

## Reprise sur l’autre machine

1. Extraire le ZIP vers un nouveau dossier; garder l’archive originale intacte.
2. Ouvrir le dossier `KIN-SCHOOL` dans Codex et vérifier `git status --short --branch`.
3. Lire ce fichier puis `ROADMAP_ET_CAHIER_DES_CHARGES_KIN_SCHOOL_V2_0.md`.
4. Ne pas fusionner `origin/main` automatiquement : les historiques sont divergents sans base commune.
5. Réinstaller avec `bun install --frozen-lockfile`; ne connecter Supabase qu’avec les accès autorisés sur la machine de reprise.
6. Traiter le lot 0 avant toute migration ou données réelles.
