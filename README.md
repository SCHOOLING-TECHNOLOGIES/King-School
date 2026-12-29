# KING SCHOOL

KING SCHOOL est la plateforme de gestion scolaire de SCHOOLING TECHNOLOGIES pour les établissements de la RDC. L'interface est en français et pensée mobile d'abord.

## Développement local
Le projet utilise React, TypeScript, TanStack Start, Supabase et Bun.
1. Installer Bun.
2. Copier `.env.example` en `.env` et renseigner uniquement les paramètres d'un environnement de développement.
3. Exécuter `bun install --frozen-lockfile`, puis `bun run dev`.

Ne partagez jamais `.env`. Ne publiez jamais `SUPABASE_SERVICE_ROLE_KEY` dans le navigateur ou dans Git.

## Modèle produit et commercial
Le modèle SaaS d'établissement et les règles du pilote sont décrits dans :
- [Décisions produit SaaS et segmentation](docs/DECISIONS_PRODUIT_SAAS_PILOTE_2026-12-29.md)
- [Architecture OPT Gateway et OmniRoute](docs/ARCHITECTURE_OPT_GATEWAY_OMNIROUTE_2026-12-29.md)
- [Plan d'exécution de l'équipe](docs/PLAN_EQUIPE_PILOTE_SAAS_2026-12-29.md)
- [BUSINESS_RULES.md](BUSINESS_RULES.md) et [roadmap.md](roadmap.md)

L'abonnement est payé par l'établissement. Le portail Parent est inclus. Aucun abonnement parent, aucune contribution numérique par élève et aucun encaissement de minerval/frais scolaires ordinaires ne sont prévus. La comptabilité complète et le secrétariat avancé relèvent de prestations sur mesure, sur demande et avec permissions séparées.

Paiements SaaS via OPT Gateway ; IA via OmniRoute. Les intégrations restent Sandbox/à tester jusqu'à validation du marchand, des contrats API, des webhooks et des contrôles de sécurité.

## État Supabase connu à l'inventaire du 29 décembre 2026
Le projet distant est actif. Des tables historiques `ks3_*` existent encore pour les abonnements, quotas et transactions FlexMobile. La contrainte existante n'autorise que les abonnements trimestriels (`billing_period_months = 3`) et les providers historiques `mock/flexmobile`. Le Edge Function `quota-gate` est ACTIVE et gère encore les audiences école et parent. Les tables publiques inspectées ne contenaient aucune ligne au moment de l'inventaire.

Ces éléments doivent être migrés de façon versionnée et testée sur Preview ; ne pas appliquer les propositions SQL historiques ni un `db:migrate` aveugle au projet connecté. Une migration candidate, sauvegarde, revue RLS et procédure de retour arrière sont requises avant production. Aucun changement de schéma live n'est déclaré appliqué par cette branche documentaire.

## État du code
Le dépôt contient les modules scolaires décrits dans le cahier V2.0, mais la présence d'un écran ou d'une fonction dans le code ne constitue pas une preuve de recette RLS, d'utilisation multi-écoles ou de disponibilité en production. Voir les tâches de recette et le plan de pilote.

## Vérifications
Le workflow GitHub `.github/workflows/verification.yml` exécute les tests et le build. Exécuter les contrôles depuis un environnement Bun disposant des certificats réseau nécessaires. Toute PR doit contenir preuves de tests, build, revue sécurité et absence de secrets dans le bundle.
