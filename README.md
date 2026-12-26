# KING SCHOOL

Application de gestion scolaire multi-écoles pour les établissements de la République démocratique du Congo. L'interface est en français et conçue pour les téléphones.

## Développement local

Le projet utilise React, TypeScript, TanStack Start, Supabase et Bun. Le fichier `bun.lock` est le verrou des dépendances.

1. Installer Bun et ouvrir le dossier du projet dans VS Code.
2. Copier `.env.example` vers `.env` et compléter les paramètres Supabase de votre environnement de développement.
3. Dans le terminal intégré de VS Code, exécuter `bun install --frozen-lockfile`.
4. Démarrer l'application avec `bun run dev`.

Ne partagez pas `.env` et ne publiez jamais `SUPABASE_SERVICE_ROLE_KEY` dans le navigateur ou dans un dépôt. Les fichiers `.env` sont exclus de Git.

## Base de données

Les migrations locales `0000` à `0003` couvrent les comptes, élèves/classes, notes/évaluations, présences et discipline. Le mémo de reprise du 4 décembre indique que ces migrations ont déjà été exécutées dans le projet Supabase `movysiygwvockkgxamof` et que 19 tables publiques ont RLS activé. Cet état vient du mémo et reste à vérifier dans Supabase.

Les migrations `0004_finances.sql`, `0005_convocations.sql` et `0006_horaires.sql` ont été préparées ici et ne sont pas appliquées à Supabase.

Ne lancez pas `bun run db:migrate` avant d'avoir rapproché l'historique Drizzle de l'état réellement appliqué dans Supabase. L'application ne lance aucune migration au démarrage. Direction est en consultation seule; les écritures métier passent par des fonctions serveur qui vérifient le rôle et l'établissement.

Point de sécurité à examiner avec le gestionnaire de schéma du projet : la politique de `profiles` autorise la lecture des profils dont le rôle est visible par le compte connecté, ce qui inclut des numéros de téléphone (notamment ceux des membres de l'école visibles par le Préfet). Confirmer que cette portée est nécessaire; sinon, limiter l'accès direct à sa propre fiche et fournir les noms nécessaires par des fonctions/vues dédiées avec droits explicites. Aucune migration n'a été ajoutée ici : Lovable gère le schéma et l'état distant de Supabase doit d'abord être vérifié.

Le pilote sécurisé du 13 décembre a été comparé au code React. Ses contrôles d'accès par classe/matière, parent-enfant et opérations financières confirment les règles déjà portées par les migrations et fonctions serveur. Son `installation.sql` utilise cependant un autre schéma (`schools`, `members`, etc.) et s'installe sur une base vide : ne pas l'exécuter sur le projet Supabase Kin School ni le fusionner aux migrations Drizzle.

## État des modules

- Fondations, authentification par téléphone et gestion des comptes : présentes.
- Élèves, classes, liens parents, historique de classe, notes, trimestres configurables, validation préfectorale, bulletins et bilan annuel : code présent.
- Inscription en ligne (`/inscription`), fiche imprimable, validation par l'école et résultats publics par matricule et code (`/resultat`) : code présent, dépend de la proposition `06`.
- Dossier complet de l'élève avec photo, fiche PDF, dossier de classe, points par période et bulletins PDF selon la présentation en usage en RDC : code présent, dépend de la proposition `07`. Le modèle exact du ministère reste à confirmer.
- Appels, présences, incidents, sanctions et justificatifs : code présent.
- Reçus et suivi des frais scolaires : le code hérité existe, mais ces fonctions sont hors périmètre produit selon la dernière décision; désactiver les écrans et l'accès serveur avant lancement. La conservation ou suppression de ce code reste à arbitrer.
- Convocations, horaires et tableau de bord : écrans et fonctions locaux préparés; migrations `0005` et `0006` à appliquer après rapprochement du suivi.
- Finitions : application installable (manifeste, `public/sw.js`), exports CSV des élèves, des soldes et des statistiques : présents. Audit complet d'accessibilité et guide de déploiement à terminer.
- Rôles métier cumulables avec choix du rôle actif, Directeur administratif, espace Ministère, Kin Assistant, offres V5.1 avec plafonds et envoi automatique des saisies hors ligne : code présent. La base doit d'abord recevoir `docs/propositions-schema/`, non appliqué à Supabase.
- Reste à traiter avant lancement : intégration réelle FlexPay, verrous de modification des fiches, doublons simultanés, mise en place en ligne du stockage privé des photos et documents (proposition `07`).
- Un contrat `PaymentProvider` et un mock FlexPay de simulation couvrent désormais uniquement les abonnements des établissements. Le minerval est exclu. La simulation ne fournit pas d'URL de paiement et ne peut pas valider un abonnement. Le fournisseur réel attend la documentation API et les clés; aucune clé ou dépense externe ne doit être engagée sans l'accord du fondateur.
- Kin Assistant répond par règles à partir des données du rôle actif, sans IA externe, sans clé et sans coût. Une IA externe nécessite la documentation et le plan de coûts du fondateur.

## Phase 4 SaaS

- Les migrations `supabase/migrations/20261213_phase4_saas_*.sql` portent les offres, abonnements, quotas, transactions Flex Mobile et les règles RLS.
- La RPC `ks3_consume_quota` applique atomiquement une consommation et refuse le dépassement.
- L'onglet `Abonnement` affiche les offres actives, le titulaire, les quotas et l'historique. Il ne confirme aucun paiement réel.
- Le webhook `supabase/functions/flexmobile-webhook` vérifie une signature HMAC SHA-256, déduplique les événements et conserve uniquement l'empreinte du payload.
- Configurez `FLEXMOBILE_WEBHOOK_SECRET` côté serveur; ne placez ni ce secret ni `SUPABASE_SERVICE_ROLE_KEY` dans le navigateur.

KIN SCHOOL est le produit de SCHOOLING TECHNOLOGIES. Les fichiers `.env` ne sont pas inclus dans les sauvegardes; configurez des clés de développement localement et ne publiez jamais la clé `service_role`.

Les décisions fonctionnelles partagées se trouvent dans [`BUSINESS_RULES.md`](BUSINESS_RULES.md).
