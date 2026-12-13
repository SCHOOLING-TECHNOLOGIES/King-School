# KIN SCHOOL

**KIN SCHOOL** est une plateforme de gestion scolaire développée par **SCHOOLING TECHNOLOGIES**, pour les établissements de la République démocratique du Congo.

L’application est en cours de développement. Les fonctionnalités sont préparées dans une copie de travail locale; ce dépôt est privé et son contenu sera complété après revue du code et validation de la sécurité.

## Périmètre produit

- Gestion des établissements, classes, élèves et comptes par rôle.
- Notes organisées en trois trimestres, avec validation par le Préfet avant publication.
- Présences, discipline, justificatifs, finances, convocations et horaires.
- Interface française, conçue d’abord pour les téléphones.
- Les fonctions hors ligne et l’assistant de prise en main sont en cours de conception.

## Technologies et hébergement

React, TypeScript, TanStack Start, Bun et Supabase.

Vercel héberge l’interface et les fonctions serveur; Supabase reste la base de données et le service d’authentification. Les données scolaires ne sont pas déplacées dans une base Vercel. Le fichier `vercel.json` dirige actuellement la racine du domaine vers le pilote HTML. Ce pilote n’est pas encore l’application complète.

Le déploiement Vercel doit utiliser le dépôt privé `SCHOOLING-TECHNOLOGIES/Schoolink-School`. Côté Vercel, seules l’URL Supabase et la clé publishable sont destinées au navigateur. Toute clé privilégiée doit rester côté serveur et ne doit jamais commencer par `VITE_`.

## Démarrage local

1. Installer Bun.
2. Copier `.env.example` vers `.env` et renseigner les variables d’un projet Supabase de développement.
3. Installer les dépendances avec `bun install --frozen-lockfile`.
4. Démarrer avec `bun run dev`.

Ne commitez jamais `.env`, de mots de passe, de données réelles d’élèves, ni une clé Supabase privilégiée.

## Base de données

Les migrations SQL de ce dépôt ne doivent être exécutées qu’après comparaison avec le schéma et l’historique du projet Supabase de développement. Ne pas appliquer de migration à une base contenant des données réelles sans revue et sauvegarde préalables.

Le schéma Phase 4 des abonnements SaaS et ses droits RLS est dans `supabase/migrations/20261213_phase4_saas_subscriptions_quotas_flexmobile.sql`. Le titulaire établissement est le Préfet; la facturation est trimestrielle; l’historique Parent est cloisonné par compte. Le RPC de consommation atomique des quotas et l’Edge Function `quota-gate` sont également déployés sur Supabase. Les quotas chiffrés, l’interface et l’intégration Flex Mobile restent à finaliser. Voir [`docs/PHASE4-STATUS-2026-12-13.md`](docs/PHASE4-STATUS-2026-12-13.md) pour l’état, les vérifications et le suivi.

## Organisation

- Organisation : **SCHOOLING TECHNOLOGIES**
- Produit : **KIN SCHOOL**

## Module de discipline intégré

Le pilote et le rapport d’audit sont dans [`pilot3/`](pilot3/). La page [`pilot3/application/discipline-live.html`](pilot3/application/discipline-live.html) vise le schéma français déjà présent dans Supabase. Les migrations `discipline_*` étendent les tables existantes sans créer de second registre élèves. Elles ont été testées localement et appliquées au projet Kin School le 13 décembre 2026; les paramètres initiaux sont configurés, sans importer de données d’élèves. Le parcours avec comptes authentifiés reste à valider.
