# KIN SCHOOL

KING SCHOOL est la plateforme scolaire de SCHOOLING TECHNOLOGIES pour les établissements de la RDC. L’interface est en français, conçue d’abord pour téléphone. Le cahier des charges développeur V2.0 du 28 décembre 2026 est la référence produit actuelle; il remplace le modèle antérieur de frais scolaires et d’abonnements SaaS.

## Développement local

Le projet utilise React, TypeScript, TanStack Start, Supabase et Bun. `bun.lock` verrouille les dépendances.

1. Installer Bun et ouvrir le dossier dans VS Code.
2. Copier `.env.example` vers `.env` et saisir les paramètres Supabase d’un environnement de développement.
3. Exécuter `bun install --frozen-lockfile`, puis `bun run dev`.

Ne partagez pas `.env` et ne publiez jamais `SUPABASE_SERVICE_ROLE_KEY` dans le navigateur ou dans Git.

## Base Supabase

Les migrations locales `0000` à `0006` reflètent des états historiques du code. Les migrations `0004_finances.sql` et les propositions SaaS/abonnements ne correspondent plus à la V2 et ne doivent pas être appliquées au projet connecté. L’état de la base distante n’a pas été vérifié dans cette synchronisation; ne lancez pas `bun run db:migrate` avant inventaire, sauvegarde et plan de migration approuvé par Lovable.

La V2 remplace les anciens frais scolaires et abonnements par une contribution numérique de 5 USD par élève et par année scolaire (3 USD SCHOOLING TECHNOLOGIES, 1 USD EquityBCDC, 1 USD école). La demande de schéma est dans [`docs/DEMANDE_SCHEMA_CONTRIBUTION_V2.md`](docs/DEMANDE_SCHEMA_CONTRIBUTION_V2.md); elle n’a pas été appliquée à Supabase. EquityBCDC reste en Sandbox jusqu’à convention signée et documentation API.

## État du code

- Fondations, authentification par téléphone, rôles et gestion des comptes, y compris création des comptes `minedu_admin` par la Plateforme.
- Élèves, classes, dossiers, inscriptions, notes, bulletins, présences, discipline et justificatifs présents dans le code local.
- Le cumul de rôles suit la V2 : seul `admin` + `direction` est permis; un rôle est actif à la fois.
- Les écrans d’abonnement SaaS et de frais scolaires ordinaires ne sont pas exposés; les anciennes API de frais renvoient un refus et les quotas commerciaux sont désactivés.
- Le Parent a des panneaux de lecture pour les bulletins publiés et les appels entièrement renseignés de ses enfants; la conduite publiée reste à raccorder. Les RLS inter-écoles, le stockage privé des fichiers et l’état réel des migrations restent à recetter sur un projet Supabase de test avec des comptes dédiés.
- Les statistiques MINEDU-NC sont anonymisées côté base, accessibles par le rôle `minedu_admin` seulement; la validation des fonctions et des seuils RLS sur Supabase reste requise.

## Vérifications

Le workflow GitHub `.github/workflows/verification.yml` exécute `bun run test` puis `bun run build`. Dans cet environnement, l’installation des dépendances a échoué à cause d’une erreur TLS de vérification de certificat; les contrôles locaux restent à relancer dans un environnement Bun disposant de la chaîne de certificats valide.

Les décisions produit sont dans [`BUSINESS_RULES.md`](BUSINESS_RULES.md) et les jalons dans [`roadmap.md`](roadmap.md).
