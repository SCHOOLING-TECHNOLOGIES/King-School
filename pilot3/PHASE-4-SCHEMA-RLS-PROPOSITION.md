# Phase 4 — schéma SaaS, quotas et droits RLS

## Décisions du propriétaire enregistrées

- Le titulaire de l’abonnement Établissement est exclusivement le Préfet (rôle `dir`).
- La facturation est trimestrielle (3 mois). Les tarifs restent configurables par offre.
- L’historique SaaS d’un parent est privé à son compte. S’il a plusieurs enfants, son compte conserve un seul historique de paiements regroupant son activité SaaS. Aucun autre parent ou tuteur ne peut lire ce compte ni son historique.
- Le fournisseur prévu est Flex Mobile. L’API sera appelée côté serveur après configuration des accès et vérification de sa documentation. Les secrets ne vont ni dans le navigateur ni dans les tables.
- Vercel héberge l’application; Supabase reste la base de données. Le code source demeure dans le dépôt GitHub privé.

## Tables Supabase créées

- `ks3_subscription_plans` : offres school/parent, prix en unité mineure, devise, durée de 3 mois, activation.
- `ks3_subscriptions` : titulaire Préfet ou compte Parent, plan, statut, période et références du fournisseur. Un index autorise un seul abonnement courant par titulaire. Un trigger contrôle rôle, public de l’offre et immutabilité du titulaire.
- `ks3_quota_definitions` et `ks3_quota_usage` : catalogue de limites et compteurs par compte et période.
- `ks3_flexmobile_transactions` : journal des transactions SaaS, montant, statut et clés d’idempotence; aucun frais scolaire.
- `ks3_flexmobile_webhook_receipts` : identifiant d’événement et empreinte SHA-256 anti-rejeu; aucun payload complet ni donnée de carte.

## Matrice RLS

| Acteur | Offres | Abonnements et quotas | Historique des paiements | Écriture |
|---|---|---|---|---|
| Préfet titulaire | Offres actives | Son établissement seulement | Paiements SaaS de son établissement | Serveur de confiance seulement |
| Autres rôles scolaires | Aucun accès aux données privées d’abonnement | Aucun accès | Aucun accès | Aucun accès |
| Parent | Offres actives | Son propre compte | Historique de son compte, tous ses enfants relevant de ce compte | Serveur de confiance seulement |
| Autre parent/tuteur | Offres actives uniquement | Aucun accès croisé | Aucun accès croisé | Aucun accès |
| Ministère | Aucune donnée nominative | Aucun accès nominatif | Aucun accès | Aucun accès |
| Edge Function / serveur | Lecture minimale nécessaire | Gestion côté serveur | Écriture après validation Flex Mobile | Seul acteur d’écriture applicative |

RLS est activée sur les six tables. Les rôles `anon` et `authenticated` ne peuvent pas les modifier directement. Les lectures authentifiées passent par des politiques limitées au titulaire Préfet ou Parent concerné. Le `service_role` doit rester côté serveur.

## État d’implémentation

La migration `20261213_phase4_saas_subscriptions_quotas_flexmobile` est appliquée sur Supabase. Les six tables, le trigger de titularité, les cinq politiques de lecture et les grants ont été vérifiés. Les tarifs et valeurs précises des quotas n’ont pas été inventés.

Restent : RPC atomique d’application des quotas, interface abonnement et historique, Edge Function Flex Mobile (signature, idempotence et anti-rejeu), puis tests de connexion avec comptes réels. Le lancement API attend les accès et la documentation Flex Mobile. La configuration de déploiement Vercel doit pointer vers l’application pilote actuelle; l’application n’est pas encore le produit complet.
