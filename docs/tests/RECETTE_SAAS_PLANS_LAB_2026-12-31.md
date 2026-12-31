# Recette Lab — catalogue SaaS B2B école, périodes 3/6/12 et OPT Gateway

Date : 31 décembre 2026  
Projet : King School Security Lab (`rwlauafxswyuxwortzeo`) — Free  
Migration : `20261231100906_saas_school_plans_3_6_12`

## Décisions produit reprises

Le catalogue correspond à `docs/DECISIONS_PRODUIT_SAAS_PILOTE_2026-12-29.md` et à la carte Trello « Abonnement SaaS — segmentation hybride, tarifs et OPT Gateway » :

| Formule | Effectif actif | Trimestre | Semestre | Année |
|---|---:|---:|---:|---:|
| Essentielle | 1–600 | 30 USD | 55 USD | 100 USD |
| Pro | 601–1 200 | 60 USD | 115 USD | 220 USD |
| Premium | 1 201+ | 120 USD | 235 USD | 460 USD |

Les prix sont stockés en cents USD nets à recevoir par SCHOOLING TECHNOLOGIES ; les frais OPT Gateway sont séparés et ajoutés au payeur après confirmation du barème marchand. Aucun mensuel, aucun abonnement Parent, aucun frais scolaire ordinaire ou contribution numérique par élève.

## Modifications appliquées au Lab

- Autorisation de périodes `billing_period_months IN (3,6,12)`.
- Ajout de `student_min` / `student_max` au catalogue de plans.
- Neuf plans école actifs, un par formule et période.
- Les nouveaux plans sont limités à `audience='school'`.
- Les nouvelles souscriptions doivent être rattachées à un établissement et à un compte payeur scolaire ; le chemin Parent est refusé.
- Le Préfet (`dir`) et le Directeur administratif (`admin`/DA) actifs peuvent être payeurs, pour le même établissement actif.
- Les nouveaux enregistrements de facturation acceptent `opt_gateway` ; `mock` et `flexmobile` sont conservés pour test et historique.
- La table garde son ancien nom `ks3_flexmobile_*` pour préserver les références ; aucun historique n'est supprimé.
- Une fonction SQL serveur-only `ks3_resolve_school_plan(active_student_count,billing_period_months)` résout le tarif selon l'effectif et la période. Son exécution est réservée à `service_role`.

## Recette exécutée dans le Lab

Migration appliquée avec succès le 31 décembre 2026. Vérification post-migration indépendante :
- 9 plans actifs et école uniquement ;
- 600 → Essentielle, 601 → Pro, 1 200 → Pro, 1 201 → Premium ;
- périodes 3/6/12 ;
- resolver `ks3_resolve_school_plan` réservé à `service_role` (anon/authenticated : EXECUTE=false) ;
- aucun abonnement, mapping de quota, usage, transaction ou reçu webhook créé.

La migration contient également un bloc transactionnel qui contrôle :
- 9 plans actifs, école uniquement ;
- 600 → Essentielle, 601 → Pro, 1 200 → Pro, 1 201 → Premium ;
- chaque période 3/6/12 mois ;
- économie annuelle de 20 USD face à 4 trimestres et 10 USD face à 2 semestres ;
- aucun abonnement, transaction de paiement ou reçu webhook fictif créé.

## Ce qui reste volontairement vide

- `ks3_subscription_plan_quotas` : aucune limite IA publique ou mapping de quota non décidé.
- `ks3_subscriptions` : aucun abonnement ou école d'essai artificiel.
- `ks3_flexmobile_transactions` et `ks3_flexmobile_webhook_receipts` : aucun paiement simulé.
- Aucun secret OPT, checkout, webhook ni paiement réel.

## Limites / suite

- Le calcul de l'effectif actif doit être effectué par le backend depuis les élèves de l'établissement ; ne pas accepter un compteur fourni librement par le navigateur.
- Les détails précis des capacités Pro/Premium (rapports avancés, tableaux promoteur multi-sites, permissions personnalisées) restent à traduire en matrice de fonctionnalités avant d'utiliser `ks3_subscription_plan_quotas` ou de créer une nouvelle table de capacités.
- Les fonctions serveur TanStack `saas.functions.ts` et `comptes.server.ts` déclarent encore l'ancien modèle « pas d'abonnement » ; l'API de lecture des plans et la facturation/checkout restent à migrer.
- La migration Production correspondante est seulement proposée dans PR #8. Elle n'est pas appliquée. Si des données historiques Parent apparaissent avant son éventuelle application, le précontrôle fera échouer la migration pour imposer une revue manuelle.


## État final des tables de facturation après recette

| Table | Lignes |
|---|---:|
| `ks3_subscription_plans` | 9 |
| `ks3_subscriptions` | 0 |
| `ks3_subscription_plan_quotas` | 0 |
| `ks3_quota_definitions` | 0 |
| `ks3_quota_usage` | 0 |
| `ks3_flexmobile_transactions` | 0 |
| `ks3_flexmobile_webhook_receipts` | 0 |

Les plans sont un catalogue tarifaire de référence, pas des abonnements souscrits. Aucun paiement et aucun achat ne sont simulés. La table de quotas de plans reste vide parce que la matrice de capacités Pro/Premium et le modèle de fair-use IA ne sont pas encore validés.


## Edge Function et écran — vérification du 31 décembre 2026

- Edge Function `saas-catalog` : `ACTIVE`, version 3, `verify_jwt=true`, source déployée identique à `supabase/functions/saas-catalog/index.ts` sur GitHub (SHA bundle `bd4395189dfdccf2b68443e9d54c77daf80ee03c54b906333d5c08d6a20c4553`).
- Elle vérifie JWT, compte actif, établissement actif et rôle `dir/admin`, compte les élèves non archivés côté serveur, puis appelle le resolver SQL. Elle renvoie le catalogue sans lancer de checkout.
- L'écran `AbonnementPanel` consomme l'Edge Function via le module `src/lib/saas-catalog.ts`. Le scope est l'école active issue du contexte multi-espace ; le cache React Query est séparé par établissement et l'Edge Function revalide l'autorisation. CI #157, #160 et #163 SUCCESS.
- L'écran affiche le prix net de base et la note OPT Gateway ; aucun barème marchand n'est inventé et aucun paiement n'est initié.


## Intégration multi-espace et lecture du catalogue — vérification finale

- Le composant `AbonnementPanel` reçoit l'ID de l'établissement actif depuis le contexte de compte `compte.etablissement.id`. Le cache React Query utilise `["espace-saas", schoolId]` pour éviter un mélange d'établissements.
- Le module client `src/lib/saas-catalog.ts` est borné par `createClientOnlyFn`, importe dynamiquement le client Supabase du navigateur et n'importe aucun module serveur.
- Le navigateur fournit uniquement un scope établissement demandé. L'Edge Function revalide le JWT Supabase, le compte actif, l'école active et l'appartenance du rôle `dir` ou `admin` à cette école.
- L'effectif réel reste compté côté serveur ; zéro élève actif ne produit aucun plan.
- CI #160 et #163 : SUCCESS — Deno des deux Edge Functions, 106 tests unitaires, build et scan des assets navigateur.
- La recette HTTP Auth réelle de l'Edge Function n'est pas encore passée : le compte de test et le secret Lab doivent être configurés dans l'environnement GitHub `king-school-lab-e2e`. Aucun paiement/checkout n'a été lancé.
