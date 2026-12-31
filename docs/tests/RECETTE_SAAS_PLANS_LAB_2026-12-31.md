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
- Le module SaaS historique `saas.functions.ts` et son mock FlexPay ont été supprimés ; le catalogue/checkout actif est Supabase Edge. Les autres modules TanStack de scolarité restent à migrer.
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

- Edge Function `saas-catalog` : `ACTIVE`, version 6, `verify_jwt=true`, source déployée identique à `supabase/functions/saas-catalog/index.ts` sur GitHub (SHA bundle `bd4395189dfdccf2b68443e9d54c77daf80ee03c54b906333d5c08d6a20c4553`).
- Elle vérifie JWT, compte actif, établissement actif et rôle `dir/admin`, compte les élèves non archivés côté serveur, puis appelle le resolver SQL. Elle renvoie le catalogue sans lancer de checkout.
- L'écran `AbonnementPanel` consomme l'Edge Function via le module `src/lib/saas-catalog.ts`. Le scope est l'école active issue du contexte multi-espace ; le cache React Query est séparé par établissement et l'Edge Function revalide l'autorisation. CI #157, #160, #163, #183 et #195 SUCCESS ; le run actuel de documentation demeure à lire.
- L'écran affiche le prix net de base et la note OPT Gateway ; aucun barème marchand n'est inventé et aucun paiement n'est initié.


## Intégration multi-espace et lecture du catalogue — vérification finale

- Le composant `AbonnementPanel` reçoit l'ID de l'établissement actif depuis le contexte de compte `compte.etablissement.id`. Le cache React Query utilise `["espace-saas", schoolId]` pour éviter un mélange d'établissements.
- Le module client `src/lib/saas-catalog.ts` est borné par `createClientOnlyFn`, importe dynamiquement le client Supabase du navigateur et n'importe aucun module serveur.
- Le navigateur fournit uniquement un scope établissement demandé. L'Edge Function revalide le JWT Supabase, le compte actif, l'école active et l'appartenance du rôle `dir` ou `admin` à cette école.
- L'effectif réel reste compté côté serveur ; zéro élève actif ne produit aucun plan.
- CI #160 et #163 : SUCCESS — Deno des deux Edge Functions, 106 tests unitaires, build et scan des assets navigateur.
- La recette HTTP Auth réelle de l'Edge Function n'est pas encore passée : le compte de test et le secret Lab doivent être configurés dans l'environnement GitHub `king-school-lab-e2e`. Aucun paiement/checkout n'a été lancé.


# Recette OPT Gateway — Security Lab

Date : 31 décembre 2026  
Projet : `rwlauafxswyuxwortzeo` (Free)  
Environnement externe : aucun appel OPT Gateway exécuté ; secrets marchands absents.

## Fonctions déployées

| Fonction | État | Version | JWT Supabase | SHA du bundle |
|---|---|---:|---|---|
| `saas-checkout` | ACTIVE | 4 | requis | `fdca721f8a5ec96ae8b010e6fcb76338aa429d4abff512fd8ca66975efa1d7c7` |
| `saas-opt-webhook` | ACTIVE | 3 | non, HMAC requis | `247d6e0ecbae360ed848af5a12e65d1faf2a5ec86662c9fca1db0369b20fc0ec` |

Les deux sources servies et leurs fichiers `_shared/optgateway.ts` ont été relus depuis Supabase et comparés aux fichiers GitHub : correspondance exacte.

## Sécurité du checkout

- `saas-checkout` accepte une session uniquement si la clé commence par `sk_test_`; une clé `sk_live_` ne satisfait pas le contrôle.
- Elle attend `OPTGATEWAY_WEBHOOK_SECRET=whsec_...`, `OPTGATEWAY_METHODS`, `KS_SAAS_RETURN_URL` HTTPS et `OPTGATEWAY_FEES_PAID_BY=customer`.
- Vérifie l'utilisateur JWT via Supabase Auth puis appelle `ks3_create_checkout_intent` avec école, période et request ID. Le montant est recalculé côté serveur depuis l'effectif actif ; le client ne peut pas imposer le tarif.
- Utilise le checkout hébergé OPT Gateway, avec référence unique, méthodes autorisées, retour HTTPS et expiration 60 minutes. La réponse fournisseur est comparée au montant, à la devise, à la référence et à l'origine/chemin de checkout officiel avant d'attacher la session.
- Le mode est fail-closed : aucun secret n'est actuellement configuré ; le handler répond 503. Aucune requête externe ne fut envoyée.

## Sécurité du webhook

- `saas-opt-webhook` utilise le corps brut, l'en-tête `OPTGateway-Signature`, HMAC-SHA256, et refuse les signatures dont le timestamp dépasse 300 secondes.
- Rejette les identifiants d'événement invalides, les références hors préfixe `KS-`, les montants non valides ou une devise différente d'USD.
- Hash SHA-256 du corps et identifiant d'événement forment la clé de déduplication ; si Supabase ne répond pas, la fonction retourne 503 pour permettre au prestataire de retenter.
- Une redirection navigateur ne crée jamais d'abonnement. Seul l'événement signé, vérifié et rapproché peut activer le plan.
- Un remboursement validé n'annule pas automatiquement le compte ou l'abonnement scolaire : transaction marquée `refunded`, intent `review_required`, revue humaine.

## Test SQL transactionnel

1. Préfet actif trouvé dans le Lab.
2. `ks3_create_checkout_intent` : intent school-only créé sur base de l'effectif SQL.
3. `ks3_attach_opt_checkout_session` : session synthétique rattachée à une URL OPT officielle.
4. `checkout.session.completed` : abonnement créé, transaction `succeeded`.
5. Même événement rejoué : marqué duplicate, aucun second abonnement.
6. `payment.refunded` : résultat `refund_manual_review`, transaction `refunded`, intent `review_required`, abonnement conservé en `active` en attendant un arbitrage humain.
7. `ROLLBACK` exécuté.

Relecture après rollback :
- `ks3_checkout_intents` : 0 ;
- abonnements : 0 ;
- transactions OPT Gateway : 0 ;
- reçus webhook OPT : 0 ;
- catalogue actif : 9 plans.

Le test ne simule pas de clé fournisseur, n'appelle pas un serveur OPT Gateway et n'essaie pas de créer un paiement externe.

## Tests Deno et CI

- `supabase/functions/_shared/optgateway.test.ts` : parseur montant mineur USD, signature HMAC correcte, corps altéré, timestamp périmé, secret erroné, header dupliqué et mal formé.
- CI #183 (PR #6) et #184 (PR #8) : SUCCESS. Deno check checkout/webhook, tests helper, tests app, build et scan des secrets navigateur.
- E2E HTTP authentifié vers Supabase reste indépendant et bloque avant le premier handler en l'absence du secret GitHub `SUPABASE_SERVICE_ROLE_KEY` de l'environnement `king-school-lab-e2e`.

## Secrets requis dans Supabase Dashboard

À ajouter directement dans Supabase > Edge Functions > Secrets, jamais dans GitHub, Vercel, `VITE_*` ou le chat :
- `OPTGATEWAY_KEY` : clé sandbox `sk_test_...` ;
- `OPTGATEWAY_WEBHOOK_SECRET` : `whsec_...` ;
- `OPTGATEWAY_METHODS` : JSON contenant uniquement des méthodes réellement activées sur le compte ;
- `OPTGATEWAY_FEES_PAID_BY=customer` : seulement après confirmation dans les paramètres du compte marchand ;
- `KS_SAAS_RETURN_URL` : URL HTTPS du futur front-end stable ;
- `KS_SAAS_CANCEL_URL` : facultative, HTTPS ;
- `KS_ALLOWED_ORIGINS` : origine exacte du futur front-end.

La grille OPT Gateway indique des frais différents suivant le moyen de paiement ; ne pas inventer un taux moyen. Les frais doivent rester à la charge du payeur conformément au contrat KING SCHOOL et aux paramètres réels du compte marchand. Aucun test externe ne peut être lancé tant que le compte marchand et les secrets ne sont pas configurés.

Documentation officielle consultée : https://docs.optgateway.com/ et https://docs.optgateway.com/tarifs.


## Corrections finales checkout / webhook — 31 décembre 2026

- `saas-catalog` v6, `saas-checkout` v4 et `saas-opt-webhook` v3 sont actives dans le Security Lab. Le code lu dans Supabase correspond aux sources GitHub de la branche #6.
- Le catalogue rend `checkout_available=true` uniquement lorsque tous les paramètres de sandbox et de webhook sont cohérents. Le bouton UI demeure désactivé autrement.
- Le checkout exige le mode sandbox `sk_test_`, le secret `whsec_`, `OPTGATEWAY_WEBHOOK_CONFIGURED=true`, des méthodes actives, une URL de retour HTTPS et `OPTGATEWAY_FEES_PAID_BY=customer`.
- Un échec incertain côté fournisseur place l'intention en revue manuelle par RPC service_role et évite de créer une autre session au retry.
- Le webhook est `verify_jwt=false` parce qu'OPT Gateway ne fournit pas de JWT Supabase ; HMAC-SHA256 et timestamp (300 secondes) sont contrôlés avant le parsing du corps brut.
- Le remboursement marque la transaction `refunded` et l'intention `review_required`, mais ne désactive pas automatiquement la souscription ou l'accès scolaire.
- Aucun secret marchand n'a été fourni ou configuré par cette intervention ; aucun checkout externe ou paiement sandbox/réel n'a été envoyé.


## Durcissement complémentaire — version 2/4 — 31 décembre 2026

- `saas-catalog` v4 inclut désormais un indicateur `checkout_available` calculé server-side à partir des secrets, de l'URL HTTPS, des méthodes et de la configuration « frais payés par le client ». Aucun paiement n'est initié par cette fonction.
- `saas-checkout` v2 exige aussi que le webhook marchand soit déclaré configuré (`OPTGATEWAY_WEBHOOK_CONFIGURED=true`) avant de créer un intent.
- Toute incertitude sur la réponse provider, la session ou son enregistrement déclenche la RPC `ks3_mark_checkout_intent_review` et place l'intent en quarantaine, afin d'éviter une seconde tentative automatique.
- Migration Lab `20261231105631_opt_checkout_quarantine_uncertain_provider_response` appliquée ; Production non modifiée.
- Test SQL transactionnel : intent marqué `review_required`, deuxième checkout refusé ; ROLLBACK et zéro résidu.
- Versions actuellement servies : `saas-catalog` v4, `saas-checkout` v2, `saas-opt-webhook` v3. Sources GitHub exactes vérifiées. Dernier CI PR #6 #199 SUCCESS.


## Version 6 du catalogue et statut de facturation sécurisé — 31/12/2026

- `saas-catalog` v6 active au Lab, JWT obligatoire. SHA du bundle `1b675c77f475519152e0c2d325485e7afe2b0eb04b590b6c8e02b1ad4ed4ea71`, source exacte GitHub.
- `saas-checkout` v4 active au Lab, JWT obligatoire. SHA du bundle `e878c6d175c5d5a5ffbeefd9e2ce1ad853f68de916f5d1baef3bfdb28b00d80c`, source exacte GitHub + helper OPT exact.
- Le catalogue réserve les détails au titulaire payeur : le Préfet/DA qui n'est pas le payeur, le Parent et un autre établissement ne reçoivent aucune référence, URL, identifiant payeur ou détail de transaction. Le non-payeur autorisé reçoit seulement le booléen de blocage du checkout.
- Test RLS en transaction annulée : Préfet payeur 1/1 visibles ; DA même école non payeur 0/0 ; Parent 0/0 ; autre école 0/0. Attribution DA temporaire également rollbackée.
- Tests unitaires : états abonnement/tentative, statuts inconnus, dates invalides, active sub/pending/unknown expiry/manual review/global lock et statuts terminaux.
- Les pages authentifiées de retour/annulation sont ajoutées. Elles ne confirment aucun paiement ; seule la signature webhook HMAC fait foi.
- Le checkout ne se déclare prêt que si l'URL de retour HTTPS est dans `KS_ALLOWED_ORIGINS`, l'annulation est sur la même origine, les méthodes marchand sont actives, la clé `sk_test_`, le secret `whsec_` et le flag webhook configuré sont présents, et les frais sont payés par le client.


## Suppression de l'ancien mode SaaS et du faux provider — 31/12/2026

- `src/lib/saas.functions.ts` supprimé : catalogue vide et simulateur de paiement obsolète. L'ancienne fonction `obtenirModeAccesProduit` a été remplacée dans DashboardPanel, AssistantPanel, ScolaritePanel, ResultatsPanel, PresencesPanel et BandeauReseau par le contexte authentifié du rôle et de l'établissement actif. Cela reste un indicateur de présentation/hors ligne, pas un contrôle de souscription payante.
- Le tableau de bord, l'assistant, la scolarité, les résultats, les présences et le bandeau réseau n'appellent plus `obtenirModeAccesProduit` via `createServerFn` ni un ancien cache React Query. Ils utilisent le contexte authentifié de l'espace actif pour la présentation/hors ligne uniquement. Les chargements et écritures de données restent protégés par les handlers et RLS.
- `src/lib/paiements-provider.server.ts`, le mock FlexPay et son test ont été retirés ; l'ancienne variante `abonnement_parent` n'est plus proposée dans le code.
- Inventaire de migration backend réduit de 87 à 84 appels `createServerFn` et de 13 à 12 modules.


## Ministère — statistique anonymisée en attente d'approbation

Le nouveau endpoint institutionnel n'ouvre aucune capacité SaaS aux parents et ne réutilise aucun handler de paiement. La RPC du Lab agrège seulement les totaux et masque les groupes sous cinq ; les répartitions par ville/niveau exigent au moins cinq écoles. Le compte `minedu_admin` n'est pas encore attribué et les deux flags d'activation ne sont pas posés. Aucun affichage statistique n'est donc activé. Les prérequis Production sont absents (`roles_attribues`) et la proposition reste hors des migrations actives.
