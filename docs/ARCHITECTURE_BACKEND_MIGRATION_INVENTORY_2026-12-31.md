# Inventaire backend et état de migration — 31 décembre 2026

## Décision d’architecture

- **Vercel : front-end uniquement.** Aucun handler métier, runtime TanStack serveur ni backend complet ne doit être exécuté sur Vercel.
- **Supabase : backend d’exécution.** PostgreSQL, RLS, Storage privé et Edge Functions/API portent les opérations métier.
- **GitHub : source de vérité du code.** Le dépôt conserve tout le front-end, le backend non encore migré, les fonctions Edge, les migrations, les tests, le CI et les documents.
- L'hébergement full-stack de l'application complète reste reporté. Ne pas choisir un autre hébergeur avant que le produit et la séparation front/back aient suffisamment pris forme.

## Projets et état vérifié

| Élément | État du 31 décembre 2026 |
|---|---|
| GitHub | PR #6 et PR #8 ouvertes, toutes deux en brouillon, aucune fusion |
| Supabase Security Lab | `rwlauafxswyuxwortzeo`, projet Free actif, 35 tables, 31 migrations enregistrées |
| Supabase Production | `movysiygwvockkgxamof`, 30 tables, 14 migrations enregistrées |
| Supabase Preview liée à `main` | `MIGRATIONS_FAILED` ; les logs de replay doivent être lus dans le Dashboard |
| Edge Functions Lab | `quota-gate` v3, `saas-catalog` v6, `saas-checkout` v4, `saas-opt-webhook` v3 et `ministere-statistiques` v3 ; toutes `ACTIVE`, JWT requis sauf webhook HMAC |
| Edge Functions Production | Ancienne `quota-gate` v1 active, JWT requis ; accepte encore school/parent et role dir seulement. `saas-catalog`, checkout et webhook ne sont pas déployés. Le code v3 et les trois autres fonctions sont candidats dans PR #8 |
| Vercel | `king-school-frontend`, framework `tanstack-start-lovable`, builds de type `LAMBDAS`, pas encore front-only |

Le Lab a cinq tables qui ne sont pas dans la Production : `roles_attribues`, `documents_eleves`, `demandes_inscription`, `acces_resultats` et `tentatives_publiques`. `roles_attribues` est une dépendance multi-espace préparée pour Production par les migrations 20261230061228/61409 dans PR #8 ; les quatre autres tables restent Lab-only sans revue dédiée et approbation explicite.

L'export complet des journaux de migrations se trouve dans `docs/INVENTAIRE_MIGRATIONS_SUPABASE_2026-12-31.md`.

## Inventaire des handlers TanStack restant à migrer

Le scan de la branche `security/fixes-nonintegrations-2026-12-29` a identifié **83 appels `createServerFn` dans 11 modules** :

| Module | Appels | Domaine principal |
|---|---:|---|
| `assistant.functions.ts` | 1 | Assistant métier |
| `bulletins.functions.ts` | 5 | Bulletins et documents |
| `comptes.functions.ts` | 13 | Comptes, rôles, espaces et authentification |
| `convocations.functions.ts` | 4 | Convocations |
| `dossiers.functions.ts` | 6 | Dossiers élèves et documents |
| `finances.functions.ts` | 4 | Frais, ajustements et paiements saisis |
| `horaires.functions.ts` | 3 | Horaires |
| `inscriptions.functions.ts` | 9 | Demandes publiques et suivi |
| `resultats.functions.ts` | 13 | Périodes, évaluations et notes |
| `scolarite.functions.ts` | 11 | Élèves, classes et mouvements |
| `vie-scolaire.functions.ts` | 14 | Appels, présences et incidents |
| **Total** | **83** | |

Six modules serveur partagés restent dans GitHub : `comptes.server.ts`, `dossiers.server.ts`, `doublons.server.ts`, `pdf.server.ts`, `plafonds.server.ts` et `public.server.ts`. Le module de mock `paiements-provider.server.ts`, son test `paiements-provider.test.ts` et le module SaaS historique `saas.functions.ts` ont été supprimés lorsqu'il a été confirmé qu'ils n'étaient plus utilisés.

## Edge Functions actives dans le Security Lab

### 1. `saas-catalog`

- Source GitHub : `supabase/functions/saas-catalog/index.ts`.
- État Supabase : `ACTIVE`, version 6, `verify_jwt=true`.
- SHA du bundle déployé : `bd4395189dfdccf2b68443e9d54c77daf80ee03c54b906333d5c08d6a20c4553`. La source relue dans Supabase correspond au fichier GitHub.
- Vérifie le JWT auprès de Supabase Auth, le profil actif, l'établissement actif et un rôle `dir` (Préfet) ou `admin` (DA) rattaché au même établissement.
- Compte côté serveur les élèves non archivés (`students.archive=false`) avec `count=exact`. Le navigateur ne fournit jamais l'effectif de tarification.
- Appelle `ks3_resolve_school_plan` pour les périodes 3, 6 et 12 mois et renvoie le prix, l'effectif et la formule. Pour zéro élève actif, aucun plan n'est renvoyé.
- Retourne `target_payment_provider=opt_gateway`, `checkout_started=false` et `payment_initiated=false`. Ce endpoint est un catalogue en lecture seule : pas de souscription, checkout ni paiement.
- Le front-end utilise `src/lib/saas-catalog.ts` avec `createClientOnlyFn` et `supabase.functions.invoke("saas-catalog")`. Les détails (abonnement et dernière tentative) ne sont renvoyés qu'au payeur enregistré ; les autres responsables reçoivent uniquement `checkout_blocked`, sans référence, URL ni données du payeur.
- `AbonnementPanel` reçoit l'ID de l'établissement actif ; il scinde le cache React Query par école. Le backend revalide le JWT et tous les droits. Le navigateur n'utilise plus `user_roles.maybeSingle()`, qui était incompatible avec les comptes multi-rôles/multi-écoles.
- Le panneau n'est proposé qu'aux rôles Préfet et DA. Parent ne voit pas de souscription ni de contribution numérique.
- CI PR #6 : #199, #203, #207, #208 et #209 terminés SUCCESS. CI PR #8 : #200 et #202 SUCCESS ; les premiers runs #204–#211 ont échoué pendant l'ajout de la configuration de vérification (runner E2E absent de cette branche, puis scan navigateur à corriger). Après ajout des deux scripts de contrôle dans PR #8, le run #212 est SUCCESS sur la tête actuelle : identifiants de migrations, quatre vérifications Deno, tests HMAC, tests applicatifs, build et scan du bundle navigateur. Aucun appel HTTP Edge authentifié avec un vrai compte de test n'est encore déclaré réussi.

### 2. `quota-gate`

- Source GitHub : `supabase/functions/quota-gate/index.ts`.
- État Supabase : `ACTIVE`, version 3, `verify_jwt=true`.
- SHA du bundle déployé : `7531bd713777567aeebae26bf26c869fdcf232c5132735bf01631d9bf1b9659`. La source relue dans Supabase correspond au fichier GitHub.
- Vérifie le jeton utilisateur auprès de Auth, le profil actif, l'établissement actif et le rôle `dir` ou `admin`.
- N'accepte que l'audience `school` ; le Parent est refusé.
- La RPC `public.ks3_consume_quota(text,uuid,uuid,text,integer)` reste `SECURITY DEFINER`, avec `EXECUTE` réservé à `service_role`. `anon` et `authenticated` n'ont pas d'exécution directe.
- La consommation est agrégée au niveau de l'école. Lorsqu'un abonnement existe, le titulaire réellement enregistré est préservé ; un autre opérateur autorisé de la même école peut utiliser le quota.
- Test SQL transactionnel réussi : Préfet autorisé, DA autorisé dans le même établissement, Parent refusé. `ROLLBACK` vérifié ; zéro donnée temporaire et aucun rôle résiduel.
- **Limite actuelle :** `ks3_quota_definitions=0`, `ks3_subscription_plan_quotas=0` et `ks3_quota_usage=0` dans le Lab. Le moteur d'usage interne n'est donc pas configuré avec un code de quota consommable. Ne pas brancher de quota IA public ni présenter ce moteur comme une fonctionnalité de quotas activée.
- Le CORS autorise seulement localhost:3000/5173 par défaut. Définir `KS_ALLOWED_ORIGINS` quand le domaine front-only sera stabilisé.


### 3. `saas-checkout`

- Source : `supabase/functions/saas-checkout/index.ts`; active dans le Security Lab, version 4, `verify_jwt=true`, bundle SHA `e878c6d175c5d5a5ffbeefd9e2ce1ad853f68de916f5d1baef3bfdb28b00d80c`.
- Source relue depuis Supabase : identique au fichier GitHub. Le helper `_shared/optgateway.ts` de la version déployée correspond aussi au fichier GitHub.
- Vérifie le JWT utilisateur et demande à la RPC `ks3_create_checkout_intent` de recalculer l'effectif, le plan et le prix côté serveur. Aucun prix client n'est accepté.
- Appelle uniquement la page checkout hébergée `https://pay.optgateway.com/v1/checkout/sessions`, contrôle l'URL de retour officielle, l'ID de session, la référence, la devise et le montant.
- Configuration fail-closed : refuse de démarrer sans clé `sk_test_`, secret `whsec_`, liste de moyens de paiement valide, URL HTTPS de retour et `OPTGATEWAY_FEES_PAID_BY=customer`. La clé live `sk_live_` est explicitement refusée par ce code.
- La fonction est déployée en v2. Elle exige aussi `OPTGATEWAY_WEBHOOK_CONFIGURED=true` et utilise `ks3_mark_checkout_intent_review` pour mettre en quarantaine tout doute réseau/provider ; aucune clé marchand n'est configurée, donc aucun paiement n'a été demandé.

### 4. `saas-opt-webhook`

- Source : `supabase/functions/saas-opt-webhook/index.ts`; active dans le Security Lab, version 3, `verify_jwt=false`, bundle SHA `247d6e0ecbae360ed848af5a12e65d1faf2a5ec86662c9fca1db0369b20fc0ec`.
- Source et helper partagés relus dans Supabase : identiques aux fichiers GitHub.
- Valide le corps brut avec HMAC-SHA256, l'en-tête `OPTGateway-Signature`, un timestamp à ±300 secondes, la référence, le montant, la devise et l'ID de session pour `checkout.session.completed`.
- Déduplique par identifiant d'événement et hash du corps ; une erreur réseau vers Supabase répond `503` afin que le prestataire puisse retenter. Un événement mal signé ou mal formé reçoit `400`.
- Pour le succès de paiement, le webhook n'active l'abonnement qu'après contrôle serveur et après le checkout enregistré. Pour un remboursement, la transaction est marquée `refunded` et le dossier passe `review_required` ; l'abonnement et l'accès aux données scolaires ne sont pas annulés automatiquement. Une revue humaine est nécessaire.
- Déployée en v3 ; le commentaire source est aligné sur la règle de revue manuelle. Aucun secret `whsec_` n'est configuré ; aucune requête externe ou réception webhook réelle n'a été testée.

### Endpoint retiré

`flexmobile-webhook` est un endpoint de retrait qui renvoie `410 FLEXMOBILE_RETIRED`. Il ne traite pas de paiement ou de webhook actif. L'historique des tables FlexMobile est conservé ; OPT Gateway est seulement le prestataire cible des nouveaux flux.

### Edge Function Production préexistante — `quota-gate` v1

Production possède déjà une ancienne fonction `quota-gate` active (version 1, `verify_jwt=true`, SHA `61cfd7d181ffabd616e719ef7af65ed2424449ff128a862d62091884353a27f9`). Son code utilise les variables historiques `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY`, accepte `audience=school|parent`, exige le rôle Parent pour le chemin Parent et le seul rôle Préfet `dir` pour le chemin école. Elle vérifie aussi que le demandeur est le titulaire de l'abonnement école. La RPC Production `ks3_consume_quota` permet toujours les audiences school/parent et son EXECUTE est limité à `service_role`.

Au contrôle du 31 décembre :
- l'enum `app_role` Production ne contient ni `admin` ni `minedu_admin` ;
- `roles_attribues` n'existe pas en Production ;
- `user_roles` contient zéro ligne ;
- les six définitions quota Production sont toutes audience `school`, les plans/souscriptions/usages sont à zéro.

Cette v1 n'est donc pas identique à la règle produit school-only et Préfet/DA. Ne pas la remplacer isolément : PR #8 prépare d'abord les deux migrations de rôles/espaces, les migrations SaaS/quota et les Edge Functions candidates ; `ministere-statistiques` reste un candidat désactivé car Production ne possède pas `roles_attribues`. Aucune migration ou fonction candidate PR #8 n'a été appliquée/déployée en Production.

## Recette SaaS exécutée dans le Lab

Migration `20261231100906_saas_school_plans_3_6_12` appliquée au Lab :

| Formule | Effectif actif | Trimestre | Semestre | Année |
|---|---:|---:|---:|---:|
| Essentielle | 1–600 | 30 USD | 55 USD | 100 USD |
| Pro | 601–1 200 | 60 USD | 115 USD | 220 USD |
| Premium | 1 201+ | 120 USD | 235 USD | 460 USD |

- Neuf plans actifs, école uniquement, stockés en cents USD nets de base.
- Tests des seuils 600/601/1 200/1 201 réussis.
- Périodes 3/6/12 et économies annuelles testées : 20 USD de moins que quatre trimestres et 10 USD de moins que deux semestres pour chacune des formules.
- Le resolver `ks3_resolve_school_plan(integer,smallint)` n'est exécutable que par `service_role`.
- Zéro souscription, zéro mapping plan/quota, zéro définition de quota, zéro usage, zéro transaction et zéro reçu webhook créés.
- Le checkout OPT Gateway et le webhook signé sont codés et déployés dans le Lab (`saas-checkout` v2, `saas-opt-webhook` v3). Le checkout exige une clé `sk_test_`, un secret `whsec_`, le flag `OPTGATEWAY_WEBHOOK_CONFIGURED=true`, des méthodes actives, une URL HTTPS et les frais client. Le webhook public exige une signature HMAC-SHA256 avant de lire le corps JSON. Aucune clé marchand n'a été ajoutée par cette intervention ; aucune requête externe de paiement n'a été envoyée.

Migration quota `20261231101312_quota_rpc_school_admin_roles` également appliquée au Lab. Rapport : `docs/tests/RECETTE_QUOTA_RPC_LAB_2026-12-31.md`.

## Sécurité et performances de la base

### Security Lab

- Retrait des privilèges `TRUNCATE`, `REFERENCES`, `TRIGGER` et `MAINTAIN` sur toutes les tables publiques pour `anon`, `authenticated` et `service_role` ; les droits CRUD nécessaires sont préservés.
- 43 index FK créés ; l'Advisor est passé de 48 à 5 alertes FK. Les cinq restantes sont déjà couvertes par des index composites utilisant les mêmes colonnes dans l'ordre inverse. Aucun doublon n'a été ajouté uniquement pour faire tomber le compteur.
- Advisor : 7 tables RLS-enabled/no-policy (tables intentionnellement exposées uniquement par service_role), 5 FK sans index couvrant, 58 index inutilisés dans un Lab à faible trafic et un avertissement Auth sur la protection des mots de passe compromis désactivée.
- Les index inutilisés restent à réévaluer après charge représentative ; aucune suppression automatique.

### Production

- Migration `20261231001813_consolidate_tenant_select_policies` appliquée : dix avertissements `multiple_permissive_policies` supprimés, grants conservés.
- Advisor : 2 tables RLS-enabled/no-policy info, 45 FK sans index et 23 index inutilisés.
- Les corrections équivalentes sont candidates dans PR #8 ; aucune n'a été appliquée en Production.

## CI et E2E

- CI de vérification #157, #158, #159, #160, #161, #162 et #163 : SUCCESS sur leurs commits respectifs. Le dernier run #163 est SUCCESS.
- Le workflow E2E HTTP #62 a échoué au précontrôle, parce que `SUPABASE_SERVICE_ROLE_KEY` est absent de l'environnement GitHub `king-school-lab-e2e`. Checkout, installation, démarrage serveur, handlers et parcours Storage ont été SKIPPED ; aucun handler applicatif n'a été appelé.
- Le secret doit être ajouté par un administrateur dans GitHub > Settings > Environments > `king-school-lab-e2e`. Il ne doit pas être collé dans le chat, dans Vercel, dans une variable `VITE_*` ou dans Git.
- Le workflow E2E est filtré sur les fichiers d'inscription, d'authentification et Storage pertinents.

## Vercel — incident et garde-fous du 31 décembre

- Les commits erronés sur `main` ont brièvement déclenché plusieurs builds Production. Les fichiers de migration SaaS ont ensuite été supprimés de `main` et replacés sur les branches PR ; l'export des migrations et le code final sont dans PR #6/#8.
- Le dernier déploiement Production observé est `dpl_HJJFMUQWf1NbJnJBbi9kB6rVDPTz`, commit `961b33a6c9a20aa7a1c65d0de5ba80daa8b35c16`, de type `LAMBDAS`, avec les trois alias `king-school-frontend*.vercel.app`.
- L'ancien déploiement Production du 28 décembre est aussi de type `LAMBDAS`; aucun déploiement statique front-only n'est disponible comme cible de rollback.
- Previews désactivées et Ignored Build Step configuré à `exit 0` pour ignorer les prochains builds Git. Le résumé de lecture projet ne retourne pas ce champ, mais l'update Vercel a été accepté.
- Le plan Hobby refuse les politiques avancées de source de déploiement (`pro_plan_required`). Aucun upgrade n'a été demandé.
- Le site existant est laissé en place pour ne pas couper le service ; aucun rollback ni pause Production n'a été exécuté.
- Aucun nouveau build Vercel ne doit être lancé avant une séparation front-only vérifiée.

## Prochain ordre d'exécution

1. Lire les logs de replay de Supabase Preview `main` et réparer l'écart historique sans réécrire le journal Production.
2. Ajouter le secret GitHub E2E du Lab ; lancer le vrai parcours HTTP et vérifier le nettoyage.
3. Poursuivre l'extraction des contrôles d'identité, tenant et rôles depuis les modules TanStack vers des Edge Functions.
4. Migrer inscription, accès public aux résultats, Storage, dossiers, PDF, scolarité, bulletins et vie scolaire par tranche.
5. Terminer la matrice de capacités Pro/Premium et les règles de fair-use IA avant de définir des quotas internes.
6. Ajouter les secrets sandbox OPT dans Supabase Edge Functions Secrets (jamais dans le chat ou Git), confirmer dans l'espace marchand que les frais sont supportés par le client, puis exécuter le vrai test hosted-checkout/webhook en mode test.
7. Construire le front-end statique et vérifier l'absence de toute Lambda avant de réactiver Vercel.
8. Ne soumettre les migrations candidates PR #8 à Production qu'après revue, sauvegarde, validation Preview, tests RLS/rollback et Go/No-Go explicite.

## Documents de preuve

- `docs/INVENTAIRE_MIGRATIONS_SUPABASE_2026-12-31.md`
- `docs/tests/RECETTE_PRIVILEGES_NON_DML_LAB_2026-12-31.md`
- `docs/tests/RECETTE_INDEX_FK_LAB_2026-12-31.md`
- `docs/tests/RECETTE_SAAS_PLANS_LAB_2026-12-31.md`
- `docs/tests/RECETTE_QUOTA_RPC_LAB_2026-12-31.md`
- `docs/ARCHITECTURE_DEPLOIEMENT_FRONT_BACK_2026-12-31.md`

## Recette OPT Gateway — 31 décembre 2026

- Le schéma checkout Lab contient `ks3_checkout_intents`, référence unique, idempotence par école/payeur/request, une seule tentative ouverte par école, et RPC `ks3_create_checkout_intent`, `ks3_attach_opt_checkout_session`, `ks3_process_opt_checkout_webhook`.
- RPC en `SECURITY DEFINER`, `EXECUTE` réservé à `service_role`; table RLS sans droit direct `anon/authenticated`.
- Regex URL de checkout corrigée : URL officielle `https://pay.optgateway.com/pay/...` acceptée, domaine tiers refusé.
- Migration `20261231104933_fix_opt_gateway_checkout_safety` : durée d'intention 60 minutes, expiration, verrou par école, blocage d'un double checkout et contrôle d'un abonnement courant.
- Migration `20261231105418_opt_refund_manual_review_no_auto_cancel` : remboursement vérifié = transaction `refunded`, intent `review_required`, pas d'annulation automatique de l'abonnement ou des données scolaires.
- Test transactionnel SQL : intent créé, session attachée, succès → abonnement créé, événement dupliqué ignoré, remboursement → transaction refunded + revue manuelle ; après ROLLBACK : zéro intent, zéro abonnement, zéro transaction et zéro reçu OPT résiduel.
- Deno tests : parsing exact des montants USD, signature HMAC valide, corps modifié rejeté, signature périmée, mauvais secret, doublons et valeurs malformées. Les workflows de vérification #188 à #199 terminés sur leurs commits respectifs sont SUCCESS ; le dernier run #199 valide la tête courante de PR #6.
- Checkout UI : bouton visible mais désactivé tant que `checkout_available` n'est pas vrai. Un changement de période réinitialise la clé d'idempotence ; les reprises d'une même demande réutilisent la même clé.
- Les réponses OPT incertaines sont mises en revue manuelle via `ks3_mark_checkout_intent_review` afin d'éviter de créer une deuxième session automatiquement.
- Limite restante : aucun secret marchand n'a été fourni ou configuré par cette intervention ; le compte marchand doit confirmer les méthodes, la page webhook enregistrée, le barème et le mode de frais client. Les fonctions sont actives mais fail-closed ; aucun paiement réel ou externe n'a eu lieu.
- Rapport : `docs/tests/RECETTE_OPT_GATEWAY_LAB_2026-12-31.md`.


## État final des fonctions de paiement — 31 décembre 2026

| Fonction | Version | JWT Supabase | Contrôles |
|---|---:|---|---|
| `saas-catalog` | v6 | requis | Profil/école/rôle ; effectif DB ; `checkout_available` calculé côté Edge |
| `saas-checkout` | v4 | requis | Clé `sk_test_`, secret webhook, flag marchand, méthodes, retour HTTPS et frais payés par le client ; quarantaine des réponses incertaines |
| `saas-opt-webhook` | v3 | non | Signature HMAC-SHA256 sur le corps brut, timestamp 300 s, événements idempotents |
| `quota-gate` | v3 | requis | Établissement actif, Préfet/DA, audience école, Parent refusé |

Le webhook est délibérément `verify_jwt=false` parce que le fournisseur de paiement ne possède pas de session Supabase. La fonction ne fait confiance qu'à une signature HMAC valide et à une référence, un montant, une devise et un événement traités côté serveur.

Le flag `OPTGATEWAY_WEBHOOK_CONFIGURED=true` ne doit être activé qu'après avoir enregistré et testé l'URL webhook officielle dans le compte marchand. Les secrets doivent être conservés dans Supabase Edge Function Secrets, jamais dans GitHub source, Vercel, variables `VITE_*` ou chat.


## Dernier garde-fou de réponse incertaine — 31 décembre 2026

- Migration Lab `20261231105631_opt_checkout_quarantine_uncertain_provider_response`.
- RPC `ks3_mark_checkout_intent_review(uuid,text)` : service_role seulement, SEC DEF, codes de quarantaine autorisés.
- `saas-checkout` v4 marque l'intent `review_required` sur réponse fournisseur incertaine, rejet, montant inattendu, URL/JSON invalide ou session impossible à enregistrer.
- Une tentative école suivante est bloquée tant qu'une revue humaine n'a pas clos l'intent.
- Test SQL : quarantaine appliquée, deuxième demande rejetée, rollback sans résidu.
- Edge Functions réellement servies : `saas-catalog` v6, `saas-checkout` v4, `saas-opt-webhook` v3 ; sources exactes vérifiées dans GitHub.


## Contrôle avant remise en privé — 31 décembre 2026

- Dépôt GitHub `SCHOOLING-TECHNOLOGIES/King-School` encore public au dernier contrôle ; aucune modification de visibilité effectuée.
- Scan ciblé de 17 fichiers critiques sur la branche PR #6 : workflows, `.env.example`, `.gitignore`, configuration Supabase, quatre Edge Functions, helper de signature, intégration Supabase et composants SaaS.
- Aucun motif de clé live OPT, secret Supabase, token GitHub, clé AWS, clé privée ou URL Postgres avec mot de passe trouvé.
- Le seul motif `whsec_` détecté est le secret synthétique de test dans `optgateway.test.ts` ; il ne sert qu'à signer les tests locaux Deno.
- `.env.example` contient uniquement des variables vides ; `.gitignore` ignore `.env`, fichiers de clés privées et configurations locales.
- Limite de l'audit : ce scan de fichiers actuels ne constitue pas un audit forensique complet de chaque ancien commit. Vérifier GitHub Secret Scanning / Push Protection et révoquer tout vrai secret qui aurait été commité dans le passé avant de considérer l'historique comme assaini.


## Préparation Production dans PR #8 — contrôle du 31 décembre

PR #8 contient désormais :
- les prérequis `20261230061228_add_admin_and_minedu_app_roles` et `20261230061409_school_spaces_parent_prof_and_bulletin_domain` ;
- les migrations privilèges, index FK, tarifs SaaS, quota school-only et cinq migrations OPT ;
- les quatre Edge Functions SaaS/quota et leurs tests, plus `ministere-statistiques` et son validateur d'anonymisation, tous conservés comme candidats dans les branches.

Tous ces changements restent des candidats. Le journal Production demeure à 14 migrations ; les Edge Functions présentes en Production se limitent à l'ancienne `quota-gate` v1. La Preview liée à `main` est toujours `MIGRATIONS_FAILED`, donc aucun merge ni déploiement ne doit être fait avant réparation de la Preview et revue des DDL.


## Mise à jour checkout OPT / RLS — 31 décembre 2026

- Le journal du Security Lab comporte maintenant 31 migrations ; Production reste à 14. Les deux derniers jalons sont `20261231110956_opt_school_billing_read_scope` et `20261231111151_add_checkout_intent_fk_indexes`. Leur pendant Production est uniquement candidat dans PR #8.
- Les policies RLS des souscriptions et des transactions retirent toute lecture Parent ; le payeur d'école Préfet/DA actif, pour le même établissement, est le seul profil pouvant lire ses propres données de facturation. RLS est activée ; aucun droit de modification direct n'est donné au navigateur.
- Trois index checkout ajoutés sur les colonnes FK du payeur, du plan et de l'abonnement. Advisor Lab : 8 → 5 FK non indexées ; 58 index non utilisés sont à suivre après charge réaliste.
- Test SQL multi-écoles : succès, idempotence, attachement, rejeu, remboursement et divergence de montant, puis ROLLBACK ; les quatre tables de facturation OPT reviennent à zéro.
- Les quatre sources Edge Functions et les fichiers du helper HMAC ont été comparés au contenu servi par Supabase : correspondance exacte.


## Mise à jour finale — statut payeur, retours navigateur et tests RLS (31/12/2026)

- Edge Functions Lab relues après déploiement : `quota-gate` v3 (JWT), `saas-catalog` v6 (JWT), `saas-checkout` v4 (JWT), `saas-opt-webhook` v3 (HMAC, sans JWT Supabase), `ministere-statistiques` v3 (JWT, flags d'approbation fermés par défaut).
- SHA bundle `saas-catalog` v6 : `1b675c77f475519152e0c2d325485e7afe2b0eb04b590b6c8e02b1ad4ed4ea71`. SHA bundle `saas-checkout` v4 : `e878c6d175c5d5a5ffbeefd9e2ce1ad853f68de916f5d1baef3bfdb28b00d80c`. Sources servies et helper partagé OPT comparés exactement aux sources GitHub.
- `saas-catalog` renvoie les détails d'abonnement/checkout uniquement si `school_subscriber_user_id` / `payer_user_id` correspond à l'utilisateur authentifié. Les autres opérateurs actifs de l'école reçoivent seulement un booléen `checkout_blocked`, sans référence fournisseur, URL checkout ou identifiant du payeur.
- Tests RLS en transaction annulée : (1) Préfet payeur : 1 souscription + 1 transaction visibles ; (2) DA même école mais non payeur : 0/0 ; (3) Parent même école : 0/0 ; (4) payeur d'une autre école : 0/0. ROLLBACK a aussi annulé l'attribution DA temporaire.
- Le front-end expose `/paiement/retour` et `/paiement/annule` sous authentification. Le retour navigateur n'active jamais l'abonnement ; seul le webhook signé change l'état.
- `estCheckoutBloque` centralise les règles client : abonnement actif, intention ouverte non expirée, expiration inconnue, revue manuelle ou verrou server-side bloquent le bouton. Tentatives échouées/annulées/expirées ne bloquent pas automatiquement.
- Tests unitaires ajoutés pour mapping des états, dates invalides, statuts inconnus et six scénarios de blocage checkout.
- Le catalogue retourne `checkout_available=true` seulement si la clé sandbox, le secret webhook, les méthodes marchandes, le flag webhook configuré, le paiement des frais par le client et une origine retour HTTPS présente dans `KS_ALLOWED_ORIGINS` sont validés. URL d'annulation facultative mais même origine.
- CI #245, #246, #247 : SUCCESS (Deno, HMAC, unit tests, build, scan secrets). Les commits de synchronisation PR #8 déclenchent leurs propres CI.


## Nettoyage du SaaS historique — 31 décembre 2026

- Le module `src/lib/saas.functions.ts` a été retiré après vérification des imports : l'ancien `obtenirEspaceSaas` renvoyait un catalogue vide, `simulerSouscriptionSaas` ne faisait que refuser la souscription et `obtenirModeAccesProduit` servait uniquement à déterminer la présentation de certaines fonctions hors ligne/statistiques.
- Les consommateurs restants (DashboardPanel, AssistantPanel, ScolaritePanel, ResultatsPanel, PresencesPanel et BandeauReseau) utilisent maintenant le contexte d'espace authentifié (`compte.role` et `compte.etablissement.id`) ou le couple `role`/`etablissementId` transmis par le shell. La règle locale reproduit l'ancien mode de présentation sans vérifier un paiement. Les handlers métier qui chargent les élèves, classes, notes, finances, présences, incidents et convocations gardent leurs contrôles serveur/RLS ; aucun droit métier n'est accordé par ce simple choix UI.
- Le shell transmet l'établissement actif au BandeauReseau ; la bannière ne dépend plus de la clé de cache React Query `mode-acces-produit`.
- Le module mock `src/lib/paiements-provider.server.ts`, qui acceptait encore `abonnement_parent` et FlexPay simulation, ainsi que son test dédié, ont été supprimés. Aucun chemin de paiement Parent ou FlexPay ne reste dans le flux SaaS actif.
- Inventaire actualisé : 83 appels `createServerFn` dans 11 modules ; six modules `*.server.ts` partagés. Les domaines restants sont listés dans ce document.


## Dernière exécution — Edge Function statistiques Ministère (31/12/2026)

- `ministere-statistiques` v3 ajoutée au Security Lab Free et active avec JWT obligatoire. Source d'entrée et helper partagé identiques aux fichiers GitHub.
- RPC `statistiques_ministere()` vérifiée : SECURITY DEFINER ; EXECUTE accordé uniquement à `service_role`, refusé à `anon` et `authenticated`.
- Validation SQL du payload agrégé : structure requise, types, seuil global et seuils par ville/niveau conformes.
- Verrou source ajouté : `MINISTERE_STATS_RELEASE_APPROVED=false` bloque l'endpoint indépendamment des secrets Edge Functions existants. Même avec les deux flags d'environnement à `true`, l'accès est refusé tant qu'un commit revu ne lève pas ce verrou. La fonction exige ensuite les flags et le rôle actif `minedu_admin` dans `user_roles` et `roles_attribues`.
- Production inchangée ; la fonction ne figure pas dans la Production et sa migration reste dans `supabase/migrations-lab/`.
- Réserve : aucun appel HTTP authentifié avec un compte Ministère synthétique n'a été exécuté. La recette HTTP et l'approbation des règles de diffusion MINEDU restent ouvertes.


## Statistiques Ministère — migration et Edge Function Lab (31 décembre 2026)

- Migration Lab appliquée : `20261231114454_ministere_statistiques_anonymisees`. Journal Lab : 31 migrations ; Production : 14.
- RPC `public.statistiques_ministere()` : `SECURITY DEFINER`, `search_path=pg_catalog`, exécutable uniquement par `service_role`. `anon` et `authenticated` sont refusés.
- Edge Function `ministere-statistiques` : `ACTIVE`, version 3, `verify_jwt=true`, bundle SHA `0954449d405c629b5feb2c020c8d4c2bc25866320c4927c05e2a2cbd5d2a3d4b`. La source et le helper `_shared/ministere.ts` servis ont été comparés aux sources GitHub.
- Contrôles : JWT/Auth, profil actif, rôle institutionnel unique `minedu_admin` sans établissement dans `user_roles` et `roles_attribues`. La fonction appelle la RPC par clé serveur puis valide strictement la forme JSON anonymisée.
- Verrou source ajouté : `MINISTERE_STATS_RELEASE_APPROVED=false` bloque l'accès même si les deux flags `KS_MINISTRY_STATS_ENABLED` et `KS_MINISTRY_STATS_POLICY_APPROVED` étaient préexistants à `true`. Le code doit être modifié dans un commit revu après approbation MINEDU avant toute diffusion.
- Seuil de suppression provisoire : cinq élèves ; les groupes Ville/Niveau exigent également cinq établissements. La granularité doit être validée par MINEDU-NC avant toute activation ou migration Production.
- Résultat réel Lab (2 écoles actives, 2 élèves, 2 classes, 3 enseignants, aucune présence) : tous les compteurs sont masqués, `parVille=[]`, `parNiveau=[]`, `presence=null`.
- Aucun rôle `minedu_admin` n'est attribué dans le Lab ; aucun test HTTP authentifié avec un compte Ministère n'a été réalisé.
- Production ne contient pas `public.roles_attribues` ; son pendant SQL est gardé dans `docs/propositions-schema/04_ministere_statistiques_anonymisees.sql` dans PR #8, pas dans les migrations actives. Aucune modification Production.
- Le handler TanStack `ministere.functions.ts` a été supprimé ; l'écran utilise `src/lib/ministere-catalog.ts` via Edge Function. Inventaire restant : 83 appels `createServerFn` dans 11 modules.


## Garde-fou fail-closed — 31/12/2026

- Constante `MINISTERE_STATS_RELEASE_APPROVED=false` intégrée dans le helper partagé et utilisée par l'Edge Function.
- Deno couvre les deux variables séparément et prouve que les valeurs `true/true` ne permettent toujours pas la diffusion avec le verrou source fermé.
- Le connecteur ne donne pas de lecture des secrets Edge Functions ; le verrou de code élimine la dépendance à une hypothèse sur leur présence. La fonction ne doit être ouverte qu'après approbation officielle et changement revu.
