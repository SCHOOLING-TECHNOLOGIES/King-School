# Passation Copilot — phases 6 et 7 de KIN SCHOOL

Date de passation : 14 décembre 2026  
Dépôt : `SCHOOLING-TECHNOLOGIES/Kin-School`  
Branche distante : `main`  
Commit de référence : `2ec49a1547804cf0b1652c68c05142942937efa0`

## Démarrage

Ouvrir le dépôt de l’organisation dans VS Code, se connecter à GitHub avec un compte déjà autorisé par `SCHOOLING-TECHNOLOGIES`, puis ouvrir Copilot Chat en mode Agent. Lire d’abord `AGENTS.md`, `BUSINESS_RULES.md`, `README.md`, `roadmap.md`, et cette passation.

Le dépôt est privé. Les droits d’accès sont accordés par l’organisation dans GitHub; ils ne se donnent pas en ajoutant des identifiants à un fichier. Ne jamais inscrire dans Git ou dans une conversation Copilot un mot de passe, jeton GitHub, clé Supabase, `service_role`, secret de webhook ou fichier `.env`. Utiliser les variables locales ignorées par Git et les secrets de l’environnement de développement.

## État confirmé au commit de référence

- Phase 5/SaaS : quota atomique et règles du mode gratuit, fenêtre hors ligne réservée aux abonnés et limitée à une heure, périmètre parent restreint, migrations de quotas et durcissement des helpers RLS.
- La migration `20261214145851_phase5_private_rls_helpers` est appliquée sur le projet Supabase `movysiygwvockkgxamof`. Sept helpers SECURITY DEFINER sont déplacés dans `private`; exécution refusée à `anon`, autorisée à `authenticated` et `service_role` pour les politiques.
- Contrôle Supabase sécurité : aucun avertissement de sécurité retourné après cette migration.
- GitHub Actions sur le commit de référence : tests et build réussis.
- `main` est l’unique branche distante au moment de la passation.
- La table `user_roles` est vide. Les parcours de réussite avec de vrais comptes Établissement/Parent et la séparation réelle entre deux établissements ne sont donc pas validés en E2E.
- L’environnement Supabase connecté ne permet pas la création d’une branche de test sur le forfait constaté. Ne pas créer de faux comptes ou données de test dans la base active.
- L’analyse Supabase remonte encore des avertissements de performance RLS (initplan et politiques permissives multiples). Ce ne sont pas des alertes sécurité; évaluer et optimiser avec tests de non-régression.
- Vercel est hors périmètre actuel.

## Attention : le découpage des phases est incohérent

Les documents actuels ne nomment pas les phases de façon cohérente : `roadmap.md` définit la phase 6 comme tableau de bord/convocations/horaires/administration et la phase 7 comme abonnements SaaS, alors que le travail le plus récent présente les abonnements, quotas et mode hors ligne comme phase 5. Le `README.md` contient aussi des statuts historiques qui peuvent être périmés.

Avant de coder, comparer le code et migrations réels à ces documents, proposer une table de correspondance unique des phases 1 à 7, signaler les contradictions dans un court rapport, puis demander validation du responsable produit si la portée des phases 6/7 reste ambiguë. Ne pas déplacer ou renommer des fonctionnalités uniquement pour faire correspondre les numéros.

## Méthode de travail demandée

1. Faire un inventaire du code, migrations, tests et écrans existants. Distinguer « présent », « testé localement », « appliqué sur Supabase » et « validé avec comptes réels ».
2. Proposer des lots petits, avec critères d’acceptation fonctionnels, techniques et sécurité avant chaque lot.
3. Travailler sur le clone local à partir du commit indiqué; préserver les changements du propriétaire et vérifier `git status` avant toute opération.
4. Le dépôt doit rester dans l’organisation et sur une seule branche distante `main`. Ne pas créer de dépôt personnel, ne pas pousser une branche distante supplémentaire, ne pas forcer un push et ne pas écraser l’historique. Préparer les changements et leur revue; synchroniser seulement par un commit normal sur `main` après validation du propriétaire.
5. Pour chaque changement de schéma, ajouter une migration SQL versionnée dans `supabase/migrations/`; ne jamais modifier une migration déjà appliquée. Vérifier l’état distant, appliquer d’abord en environnement isolé lorsque disponible, puis vérifier les politiques RLS, privilèges et fonctions. En l’absence d’environnement isolé, fournir une procédure de validation et obtenir revue humaine avant toute DDL à risque.
6. Ne pas fabriquer de rôles ou d’identités en production. Préparer des fixtures/test doubles et des tests RLS automatisés isolés. Couvrir accès autorisé, refus, isolation inter-écoles, comptes cumulant plusieurs rôles, parent limité à ses enfants, et accès anonyme.
7. Après chaque lot, lancer les commandes documentées dans `package.json` et CI (tests, typecheck/build). Examiner les changements de migrations et le diff; rapporter les échecs au lieu de les contourner.
8. Mettre à jour `roadmap.md` et `README.md` seulement après validation des faits et du nouveau découpage.

## Livrables pour les phases 6 et 7

- Note d’audit de départ : statut fichier/fonctionnalité, blocages et correspondance des numéros de phase.
- Proposition de critères d’acceptation par phase avant implémentation.
- Implémentation découpée et migrations réversibles/sûres autant que possible.
- Tests de permissions et tests fonctionnels automatisés avec données fictives hors production.
- Rapport final : fichiers modifiés, migrations appliquées ou en attente, résultats CI, alertes Supabase restantes et scénarios qui exigent de vrais comptes.
- Aucun secret dans les livrables.

## Première tâche Copilot

« Inspecte le dépôt au commit indiqué. Ne modifie aucun fichier et n’exécute aucune migration. Compare `AGENTS.md`, `BUSINESS_RULES.md`, `README.md`, `roadmap.md`, le code et les migrations. Rédige un audit concis des fonctionnalités déjà présentes et des écarts, puis propose une correspondance non ambiguë des phases 1 à 7 en signalant les contradictions sur la phase 5, 6 et 7. Dresse ensuite les critères d’acceptation et un plan de tests isolés RLS pour les phases 6 et 7. N’invente pas les décisions produit manquantes et ne touche pas à la base Supabase active. »
