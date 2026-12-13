# KIN SCHOOL

**KIN SCHOOL** est une plateforme de gestion scolaire développée par **SCHOOLING TECHNOLOGIES**, pour les établissements de la République démocratique du Congo.

L’application est en cours de développement. Les fonctionnalités sont préparées dans une copie de travail locale; ce dépôt est privé et son contenu sera complété après revue du code et validation de la sécurité.

## Périmètre produit

- Gestion des établissements, classes, élèves et comptes par rôle.
- Notes organisées en trois trimestres, avec validation par le Préfet avant publication.
- Présences, discipline, justificatifs, finances, convocations et horaires.
- Interface française, conçue d’abord pour les téléphones.
- Les fonctions hors ligne et l’assistant de prise en main sont en cours de conception.

## Technologies

React, TypeScript, TanStack Start, Supabase et Bun.

## Démarrage local

1. Installer Bun.
2. Copier `.env.example` vers `.env` et renseigner les variables d’un projet Supabase de développement.
3. Installer les dépendances avec `bun install --frozen-lockfile`.
4. Démarrer avec `bun run dev`.

Ne commitez jamais `.env`, de mots de passe, de données réelles d’élèves, ni une clé Supabase privilégiée. La clé `SUPABASE_SERVICE_ROLE_KEY` doit rester exclusivement côté serveur.

## Base de données

Les migrations SQL de ce dépôt ne doivent être exécutées qu’après comparaison avec le schéma et l’historique du projet Supabase de développement. Ne pas appliquer de migration à une base contenant des données réelles sans revue et sauvegarde préalables.

## Organisation

- Organisation : **SCHOOLING TECHNOLOGIES**
- Produit : **KIN SCHOOL**

## Module de discipline intégré

Le pilote et le rapport d’audit sont dans [`pilot3/`](pilot3/). La page [`pilot3/application/discipline-live.html`](pilot3/application/discipline-live.html) vise le schéma français déjà présent dans Supabase. Les migrations `discipline_*` ci-dessous étendent les tables existantes sans créer de second registre élèves. Elles ont été testées localement et appliquées au projet Kin School le 13 décembre 2026; les paramètres initiaux sont configurés, sans importer de données d’élèves. Le parcours avec comptes authentifiés reste à valider.
