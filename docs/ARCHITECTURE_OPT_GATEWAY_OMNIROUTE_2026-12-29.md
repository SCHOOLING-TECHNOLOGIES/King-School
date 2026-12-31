# Architecture cible — SaaS, OPT Gateway et OmniRoute
Date : 29 décembre 2026
Branche : `product/saas-pilot-2026-12-29`
Statut : spécification technique de travail ; aucune migration ni intégration live n'est autorisée par ce document.

## 1. Principes d'architecture

- Client web React/TypeScript/TanStack : aucune clé bancaire, OmniRoute ou service_role.
- Fonctions serveur / Supabase Edge Functions : calcul des prix, création checkout, réception webhook, gestion abonnement, routage IA, contrôle autorisations et métrologie.
- Supabase PostgreSQL/Auth/Storage : source de vérité métier avec RLS par établissement.
- OPT Gateway : prestataire de paiement pour les abonnements SaaS uniquement.
- OmniRoute : passerelle pour les modèles IA candidats Mistral Large 4, Gemini 3.1 Flash-Lite et DeepSeek V4 Pro.
- GitHub : source de vérité code, changements par branche et PR.
- Vercel : hébergement du frontend seulement si la décision de déploiement est confirmée ; ne pas déplacer la logique métier/secrets dans le navigateur.

## 2. Constat de départ sur Supabase (lecture du 29/12/2026)

Projet `movysiygwvockkgxamof`, statut `ACTIVE_HEALTHY`, PostgreSQL 17.12.

Tables publiques liées à l'ancien modèle :
- `ks3_subscription_plans` ;
- `ks3_subscriptions` ;
- `ks3_quota_definitions` ;
- `ks3_quota_usage` ;
- `ks3_flexmobile_transactions` ;
- `ks3_flexmobile_webhook_receipts` ;
- `ks3_subscription_plan_quotas`.

Les compteurs renvoyés par l'inventaire indiquaient zéro ligne dans les tables publiques au moment de la lecture ; aucun plan ou paiement de production ne doit être créé pour simuler le flux.

Contraintes repérées :
- `ks3_subscription_plans.billing_period_months` impose actuellement `= 3` ;
- les colonnes `provider` des abonnements/transactions/webhooks acceptent `mock` et `flexmobile`, pas encore `opt_gateway` ;
- les transactions et reçus de webhook portent des références/idempotency, à réconcilier avec le contrat OPT Gateway ;
- la fonction Edge `quota-gate` est ACTIVE (version 1) et accepte `audience = school|parent`. Pour les écoles elle vérifie le rôle Préfet `dir`, les abonnements `trial/active/past_due` et appelle `ks3_consume_quota`. Pour les parents, elle autorise un chemin de quota Parent.
- 13 migrations apparaissaient dans l'inventaire distant, dont les anciennes migrations SaaS/FlexMobile et optimisation RLS. Ne pas conclure qu'un fichier local absent est appliqué ou inversement sans comparer les versions/DDL.

## 3. Cible des périodicités et plans

Le moteur doit supporter :
- `quarterly` = 3 mois ;
- `semiannual` = 6 mois ;
- `annual` = 12 mois.

Aucun plan mensuel au lancement.

Le prix est déterminé côté serveur par plan, périodicité, effectif actif et éventuelle règle de tolérance. Le tarif de base est le net à recevoir par SCHOOLING TECHNOLOGIES. Les frais OPT Gateway sont ajoutés au payeur après consultation du barème réel du marchand. Le montant total est arrondi selon la devise et la règle contractuelle du prestataire.

Si les frais du prestataire comprennent un pourcentage et une somme fixe, le calcul doit être fait de manière à garantir le net contractuel ; ne pas supposer une majoration simple sans vérifier si le pourcentage est calculé sur le montant brut ou net.

## 4. Contrats API applicatifs à concevoir

Les noms ci-dessous sont des noms internes provisoires, pas des endpoints OPT Gateway officiels.

### Devis serveur
Entrée autorisée : identifiant de plan + périodicité souhaitée. Le serveur récupère le contexte école et l'effectif actif dans la base ; ignore tout prix fourni par le navigateur.
Réponse prévue : `plan_code`, `billing_period`, `base_amount_minor`, `provider_fee_minor` (lorsque le barème est connu), `total_amount_minor`, `currency`, `valid_until`, `quote_reference`.

### Création checkout
Entrée : `quote_reference` et clé d'idempotence. Le serveur revalide le devis, le payeur et le montant, puis crée la session chez OPT Gateway.
Réponse : `checkout_url`, `payment_reference`, `status=pending`.
Le client ne choisit pas l'URL API, la devise ou le montant.

### Webhook OPT Gateway
- Recevoir le corps brut.
- Valider la signature exactement comme le spécifie la documentation officielle OPT Gateway.
- Vérifier identifiant d'événement, référence, école, montant, devise, statut et horodatage.
- Dédupliquer l'événement au moyen d'une contrainte unique/idempotency key.
- Mettre à jour transaction et période d'abonnement dans une transaction SQL cohérente.
- Rejeter/quarantainer les signatures invalides, références inconnues, devises/montants divergents et événements non finaux.
- La redirection navigateur ne confirme jamais un paiement.

### Lecture statut abonnement
Réponse limitée à l'école et aux rôles Préfet/DA autorisés. Parent n'accède pas au détail bancaire de l'établissement. L'accès aux notes et bulletins ne doit pas être bloqué uniquement par la présence d'un impayé, conformément à la règle métier validée.

## 5. Modifications de schéma à préparer (pas à appliquer maintenant)

- Remplacer la contrainte trimestrielle fixe par une contrainte autorisant 3, 6 et 12 mois.
- Ajouter un code de périodicité contrôlé `quarterly|semiannual|annual`, ou une correspondance canonique validée.
- Ajouter le fournisseur `opt_gateway` dans les contraintes provider, après confirmation du nom exact.
- Conserver l'historique FlexMobile et mock en lecture/historique si nécessaire ; ne pas détruire ni renommer à l'aveugle les tables existantes.
- Prévoir le stockage idempotent des événements OPT Gateway, référence de paiement et signature vérifiée (ou résultat de vérification), sans stocker de secret.
- Lier les abonnements uniquement à l'établissement et au compte payeur habilité ; supprimer le modèle d'abonnement Parent des nouveaux flux.
- Définir une règle d'état/expiration et renouvellement de l'abonnement, sans verrouiller les données scolaires sensibles par défaut.
- Le moteur de prix doit gérer les seuils de référence et la tolérance de croissance de 10 % sans changement en cours de période.

Toute migration doit être additive lorsque possible, testée sur un projet de preview ou clone, avec sauvegarde, plan de retour arrière, revue RLS et tests de non-régression.

## 6. Quota-gate et IA

Le `quota-gate` live actuel traite encore les audiences school et parent et consomme un quota. Il doit être revu :
- supprimer le rôle de payeur/abonné au niveau Parent ;
- ne pas appliquer un quota IA visible aux utilisateurs au lancement ;
- conserver les garde-fous techniques invisibles : rate limiting, budgets, alertes, détection d'abus et limites de sécurité ;
- séparer les limites IA des droits d'accès à la gestion scolaire ;
- tout appel doit être authentifié, rattaché à un établissement et au rôle actif, et journalisé sans contenu sensible inutile.
Ne pas désactiver ou redéployer le `quota-gate` de production avant un plan de migration, des tests Preview et une validation explicite.

## 7. OmniRoute et RAG

- L'appel part d'une fonction serveur authentifiée et passe par OmniRoute.
- Les identifiants modèles sont vérifiés dans le catalogue OmniRoute ; ne pas coder des noms supposés.
- Routage initial : Mistral pour l'assistant pédagogique principal ; Gemini Flash-Lite pour classification/résumé/extraction ; DeepSeek pour analyses complexes et secours, après benchmark.
- Contexte RAG strictement filtré côté serveur par établissement, rôle actif, ressources autorisées et lien Parent-enfant.
- L'IA ne modifie ni ne publie notes, bulletins, présences, sanctions, paiements ou décisions.
- Journaliser établissement, utilisateur, modèle, tokens, latence, coût quand disponible et trace de requête sans données d'élèves inutiles.
- Commercialement : usage généreux sans quota affiché ; techniquement : fair use, throttling et surveillance/coûts internes par école.

Variables serveur attendues pour l'intégration OPT :
- `OPTGATEWAY_KEY` (clé `sk_test_` en sandbox)
- `OPTGATEWAY_WEBHOOK_SECRET` (secret `whsec_`)
- `OMNIROUTE_BASE_URL`
- `OMNIROUTE_API_KEY`

Ne jamais mettre ces valeurs dans Git, un fichier d'exemple rempli, `VITE_*`, les logs ou le code client. Le nom définitif dépend des exigences exactes des API officielles.

## 8. Critères d'acceptation

1. Essentielle/Pro/Premium résolus sur l'effectif provenant de la base, pas du client.
2. Périodicités trimestre, semestre, année ; aucune option mensuelle exposée.
3. Total payé = tarif net + frais OPT réels ; SCHOOLING TECHNOLOGIES reçoit son tarif de base net.
4. Parent ne peut pas souscrire ni payer l'abonnement de l'école.
5. Webhook vérifié, idempotent et correctement rapproché ; URL retour ne suffit pas.
6. Aucune écriture ou activation par une fausse transaction.
7. Bulletins/notes restent lisibles selon droits même si abonnement non payé, sauf politique distincte approuvée.
8. OmniRoute appelé côté serveur ; clés absentes du bundle navigateur.
9. Tests de permissions/RAG avec deux écoles et au moins parent, enseignant, DA et Préfet.
10. Coûts IA internes et anomalies mesurés ; aucune limite commerciale non décidée affichée.
11. Migration/rollback, build, tests, rapport et validation sécurité disponibles.

## 9. Sources de vérité

Le présent document doit être lu avec :
- `docs/DECISIONS_PRODUIT_SAAS_PILOTE_2026-12-29.md`
- `BUSINESS_RULES.md`
- `AGENTS.md`
- `roadmap.md`

Ce document est une spécification d'architecture et doit être lu avec l'addendum d'exécution ci-dessous. Le code OPT est déployé en Lab mais le compte marchand n'est pas encore configuré ; OmniRoute reste non intégré.


## Addendum d'exécution — 31 décembre 2026

### Architecture OPT réellement déployée au Lab

- `saas-checkout` v1 : Edge Function active, JWT Supabase obligatoire.
- `saas-opt-webhook` v1 : Edge Function active, JWT Supabase désactivé car remplacé par une vérification HMAC du corps brut.
- `supabase/functions/_shared/optgateway.ts` : conversion exacte USD cents, validation HMAC-SHA256 (timestamp ±300 s), SHA-256 du payload.
- `ks3_checkout_intents` : référence unique, idempotence par école/payeur/request, une tentative ouverte par école, expiration 60 minutes.
- RPC service_role-only : `ks3_create_checkout_intent`, `ks3_attach_opt_checkout_session`, `ks3_process_opt_checkout_webhook`. RLS active sans accès direct anon/authenticated.
- Seul `checkout.session.completed` ou `payment.succeeded` dûment vérifié peut créer l'abonnement ; une URL de retour ne confirme jamais le paiement.
- Remboursement vérifié : transaction `refunded`, intent `review_required`, pas d'annulation automatique de l'abonnement ou d'accès aux données ; décision humaine.

### Configuration marchand et limites

Les fonctions sont déployées mais fail-closed :
- clé sandbox `OPTGATEWAY_KEY=sk_test_...` obligatoire ; les clés live sont refusées ;
- `OPTGATEWAY_WEBHOOK_SECRET=whsec_...` obligatoire ;
- `OPTGATEWAY_METHODS` doit contenir uniquement les moyens activés sur le compte ;
- `OPTGATEWAY_FEES_PAID_BY=customer` doit correspondre au réglage réellement choisi par le propriétaire du compte marchand ;
- `KS_SAAS_RETURN_URL` HTTPS final et `KS_SAAS_CANCEL_URL` facultative ;
- `KS_ALLOWED_ORIGINS` pour le domaine front-only final.

Les taux OPT dépendent du moyen de paiement ; ne pas coder de surcharge moyenne. La page checkout affiche les frais réels au payeur quand l'option "client paie les frais" est sélectionnée. Vérifier ce paramètre dans le dashboard marchand avant de renseigner le secret d'environnement. La configuration ne sera pas activée tant que le compte marchand n'est pas vérifié.

### Recette Lab

- SQL transactionnel : intent, attachement session, succès, déduplication, remboursement en revue manuelle ; ROLLBACK et zéro résidu.
- Deno tests : parser montants, HMAC valide, corps modifié, timestamp ancien, secret faux, duplicate/malformed headers.
- CI #183 et #184 SUCCESS.
- Pas d'appel réseau à OPT Gateway, pas de clé marchand, pas de paiement test ni réel.

Rapport : `docs/tests/RECETTE_OPT_GATEWAY_LAB_2026-12-31.md`.


## Addendum — état Production et PR #8 au 31 décembre 2026

Production possède encore une ancienne `quota-gate` v1 active (JWT requis) avec audience Parent acceptée, rôle école limité à `dir` et variables historiques Supabase. Les nouvelles sources `quota-gate` v3, `saas-catalog` v4, `saas-checkout` v2 et `saas-opt-webhook` v3 ne sont déployées qu'au Lab.

Pour préparer la mise à niveau Production, PR #8 versionne :
1. `20261230061228_add_admin_and_minedu_app_roles` ;
2. `20261230061409_school_spaces_parent_prof_and_bulletin_domain` ;
3. les migrations privilèges, index, plans 3/6/12, quota school-only et cinq étapes OPT ;
4. les quatre sources Edge Functions et leurs tests.

Constat Production : enum `app_role` sans `admin/minedu_admin`, table `roles_attribues` absente, colonne `matieres.domaine` absente, `user_roles` vide, six définitions de quota toutes audience school, zéro plan/souscription/usage. Aucune migration candidate ni fonction Edge candidate n'a été appliquée/déployée en Production. La Preview Supabase liée à `main` reste `MIGRATIONS_FAILED` ; elle doit être réparée avant merge ou déploiement.
