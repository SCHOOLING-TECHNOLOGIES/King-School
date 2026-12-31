# Recette OPT Gateway — Security Lab

Date : 31 décembre 2026  
Projet : `rwlauafxswyuxwortzeo` (Free)  
État externe : aucun appel OPT Gateway exécuté ; secrets marchands absents.

## Fonctions déployées

| Fonction | État | Version | JWT Supabase | SHA du bundle |
|---|---|---:|---|---|
| `saas-checkout` | ACTIVE | 4 | requis | `fdca721f8a5ec96ae8b010e6fcb76338aa429d4abff512fd8ca66975efa1d7c7` |
| `saas-opt-webhook` | ACTIVE | 3 | non, HMAC requis | `247d6e0ecbae360ed848af5a12e65d1faf2a5ec86662c9fca1db0369b20fc0ec` |

Les deux sources d'entrée et le helper partagé `_shared/optgateway.ts` ont été relus depuis Supabase et comparés aux fichiers GitHub : correspondance exacte.

## Sécurité du checkout

- `saas-checkout` n'accepte que `OPTGATEWAY_KEY=sk_test_...` ; une clé live ne satisfait pas le contrôle.
- Nécessite aussi `OPTGATEWAY_WEBHOOK_SECRET=whsec_...`, `OPTGATEWAY_METHODS` (valeurs autorisées : `illicocash`, `mobile_money`, `card`, `pepele`), `KS_SAAS_RETURN_URL` HTTPS, une URL d'annulation HTTPS facultative et `OPTGATEWAY_FEES_PAID_BY=customer`.
- Vérifie le JWT utilisateur via Supabase Auth et appelle `ks3_create_checkout_intent` avec l'identité vérifiée. La formule, l'effectif et le prix sont calculés côté serveur ; le client ne peut pas imposer un montant.
- Utilise `POST https://pay.optgateway.com/v1/checkout/sessions`, avec référence unique, période, méthodes proposées et expiration de 60 minutes. La réponse est contrôlée avant attachement.
- Mode fermé : aucun secret marchand n'est configuré ; le handler répond 503. Aucune requête externe ne fut envoyée.

## Sécurité du webhook

- `saas-opt-webhook` vérifie la signature HMAC-SHA256 sur le corps brut, l'en-tête `OPTGateway-Signature` et une tolérance de 300 secondes.
- Rejette les identifiants d'événement invalides, les références hors préfixe `KS-`, les montants non valides ou une devise différente d'USD.
- Hash SHA-256 du corps et identifiant d'événement assurent la déduplication ; une panne réseau/Supabase produit 503 pour laisser le prestataire retenter. Une signature mal formée ou invalide donne 400.
- Une redirection navigateur ne crée jamais d'abonnement. Seul un événement signé, vérifié, rapproché et accepté peut activer le plan.
- Remboursement vérifié : transaction `refunded`, intent `review_required`, abonnement maintenu en attente d'une revue humaine. Aucun blocage automatique des données scolaires.

## Schéma et permissions

- Table `ks3_checkout_intents` : RLS activée, aucun accès direct anon/authenticated ; opérations service_role uniquement.
- RPC `ks3_create_checkout_intent`, `ks3_attach_opt_checkout_session`, `ks3_process_opt_checkout_webhook` : SECURITY DEFINER, EXECUTE réservé à service_role.
- Idempotence par école/payeur/request ID et référence unique ; une seule tentative ouverte par école.
- URL checkout : domaine OPT officiel seulement, validée par regex SQL ; test : vraie URL OPT acceptée et domaine tiers refusé.
- Durée de validité : 60 minutes. Intent expiré ou deuxième paiement concurrent passe en revue manuelle.

## Test SQL transactionnel

1. Préfet actif trouvé dans le Lab.
2. `ks3_create_checkout_intent` : intent créé sur la base de l'effectif SQL et du resolver.
3. `ks3_attach_opt_checkout_session` : session synthétique rattachée à une URL OPT officielle.
4. `checkout.session.completed` : abonnement et transaction réussis créés.
5. Même événement rejoué : duplicate retourné, sans deuxième abonnement.
6. `payment.refunded` : résultat `refund_manual_review`, transaction `refunded`, intent `review_required`, abonnement toujours `active` en attente de décision.
7. `ROLLBACK` terminé.

Relecture après rollback :
- `ks3_checkout_intents` : 0 ;
- abonnements : 0 ;
- transactions OPT Gateway : 0 ;
- reçus webhook OPT : 0 ;
- catalogue actif : 9 plans.

Le test ne contacte pas le serveur OPT Gateway et ne constitue pas un test de paiement externe.

## Tests Deno et CI

- `supabase/functions/_shared/optgateway.test.ts` : montants USD exacts, signature HMAC, corps modifié, timestamp périmé, secret erroné, en-têtes dupliqués/malformés.
- CI #199 (PR #6) et #196 (PR #8) : SUCCESS. Deno checkout/webhook, tests, build et scan des secrets navigateur.
- Le workflow E2E HTTP des inscriptions reste bloqué avant checkout par l'absence du secret GitHub `SUPABASE_SERVICE_ROLE_KEY` dans l'environnement `king-school-lab-e2e`.

## Configuration à effectuer dans Supabase Dashboard

Secrets à saisir dans Supabase > Edge Functions > Secrets, jamais dans Git, Vercel, `VITE_*` ou le chat :
- `OPTGATEWAY_KEY` : clé test `sk_test_...` ;
- `OPTGATEWAY_WEBHOOK_SECRET` : `whsec_...` ;
- `OPTGATEWAY_METHODS` : méthodes réellement activées sur le compte ;
- `OPTGATEWAY_FEES_PAID_BY=customer` : uniquement après confirmation dans les Paramètres du compte marchand ;
- `KS_SAAS_RETURN_URL` : URL HTTPS du futur front-end stable ;
- `KS_SAAS_CANCEL_URL` : facultative, HTTPS ;
- `KS_ALLOWED_ORIGINS` : origine exacte du futur front.

La grille OPT Gateway publie des frais différents suivant le moyen de paiement. Aucun taux moyen n'est codé ; les frais restent à la charge du payeur selon la règle produit et la configuration du compte marchand.

Documentation officielle : https://docs.optgateway.com/ et https://docs.optgateway.com/tarifs.


## Quarantaine des réponses provider incertaines

- Migration `20261231105631_opt_checkout_quarantine_uncertain_provider_response`.
- RPC `ks3_mark_checkout_intent_review`, EXECUTE uniquement `service_role`.
- Le checkout v2 met en revue manuelle une tentative quand une réponse provider est incertaine, rejetée, mal formée, incohérente en montant ou non persistée.
- Tant que l'intent reste `review_required`, la RPC de création bloque un deuxième checkout de la même école.
- Test SQL transactionnel passé : une tentative quarantinée bloque la suivante ; ROLLBACK effectué et zéro intent résiduel.
- `saas-catalog` v4 expose `checkout_available=false` tant que le compte marchand/webhook test n'est pas configuré.
- État final du Lab : 30 migrations enregistrées, 9 plans actifs, 0 abonnement, 0 intent, 0 transaction et 0 reçu OPT.


## Versions finales relues après redéploiement

| Fonction | Version | SHA bundle | Correspondance GitHub |
|---|---:|---|---|
| `saas-catalog` | v6 | `03a4e62bd9cc5a655a5a3c378444415544010a0fd0ec372789fff3a466815028` | oui |
| `saas-checkout` | v4 | `fdca721f8a5ec96ae8b010e6fcb76338aa429d4abff512fd8ca66975efa1d7c7` | oui |
| `saas-opt-webhook` | v3 | `247d6e0ecbae360ed848af5a12e65d1faf2a5ec86662c9fca1db0369b20fc0ec` | oui, y compris le helper HMAC |
| `quota-gate` | v3 | `7531bd713777567aeebae26bf26c869fdcf232c5132735bf01631d9bf1b9659` | oui |

Le run GitHub Actions #199 est SUCCESS sur la tête actuelle de PR #6 : Deno check, tests de signatures HMAC, tests unitaires applicatifs, build et contrôle des bundles sans secret serveur. PR #8 run #196 est également SUCCESS.


## Situation Production — distinction du code candidat

- Production possède une ancienne `quota-gate` v1 active (JWT obligatoire), qui accepte encore Parent et ne reconnaît que le rôle Préfet `dir`. Les six définitions quota Production sont school-only mais le code RPC accepte toujours les deux audiences.
- PR #8 versionne les prérequis rôles/espaces (20261230061228 et 20261230061409), les cinq migrations OPT, le catalogue/quota, et les quatre fonctions Edge avec helper/tests. Aucun changement n'a été appliqué en Production.
- Le domaine Production reste en attente : Preview Supabase liée à `main` = `MIGRATIONS_FAILED`; rôle enum `admin`/table `roles_attribues` absents. Les quatre fonctions candidates ne doivent pas être déployées avant les migrations et tests Preview.


## Mise à jour finale — sécurité RLS et recette multi-écoles (31 décembre 2026)

### Migration RLS de consultation bancaire

- Migration `20261231110956_opt_school_billing_read_scope` appliquée au Security Lab.
- L'ancienne policy Parent/Préfet des abonnements est remplacée : seul le payeur école `school_subscriber_user_id` actif ayant `dir` (Préfet) ou `admin` (DA) dans ce même établissement actif peut lire sa souscription.
- La policy des transactions est alignée sur le même contrat ; la branche Parent est supprimée.
- La policy de lecture des plans actifs autorise Préfet et DA actifs. Le Parent n'a plus de politique de lecture des plans.
- RLS reste activée. Aucun droit SELECT n'est accordé à `anon`; aucun INSERT/UPDATE/DELETE direct n'est accordé à `authenticated`.

### Index des FK du checkout

- Migration `20261231111151_add_checkout_intent_fk_indexes` appliquée au Lab.
- Index ajoutés sur les FK `ks3_checkout_intents(payer_user_id)`, `(plan_id)` et `(subscription_id)`.
- Advisor : 8 → 5 FK non indexées. Les 5 restantes sont déjà couvertes par des index composites à colonnes inversées ; pas de doublons supplémentaires.
- 60 index non utilisés remontent au Advisor dans ce Lab peu chargé ; conserver jusqu'à un test de charge représentatif.

### Recette SQL checkout complète, transactionnelle

Test effectué dans une transaction puis annulé :
1. École A : création de l'intention Essentielle trimestre (3 000 cents), répétition de même request ID réutilise la même intention.
2. Session OPT synthétique officielle : premier attachement accepté, répétition d'attachement reconnue comme réutilisation.
3. Événement `checkout.session.completed` : souscription et transaction temporaires créées.
4. Rejeu du même identifiant d'événement et du même hash : reconnu comme doublon, aucune seconde souscription.
5. Événement `payment.refunded` : transaction passée `refunded`, intent `review_required`, souscription laissée active pour revue humaine.
6. École B : montant webhook divergent de 100 cents mis en `review_required`, aucune souscription créée.
7. `ROLLBACK`, puis relecture indépendante : intents 0, abonnements 0, transactions OPT 0, reçus webhook OPT 0.

Cette recette appelle les RPC SQL de confiance ; elle ne simule pas une signature HTTP valide jusqu'au serveur Edge et ne contacte pas OPT Gateway. Les tests HMAC sont validés séparément par Deno ; le test hosted-checkout/webhook réel attend les secrets marchand et le webhook enregistré dans le compte.



## Mise à jour de la protection payeur et du checkout (31/12/2026)

- Edge Function catalogue v6, checkout v4 actives au Lab ; SHA vérifiés et sources identiques à GitHub.
- Le catalogue réserve les champs `current_subscription` et `last_checkout` à l'utilisateur payeur enregistré. Les autres opérateurs de l'école reçoivent un indicateur `checkout_blocked` sans donnée de paiement sensible.
- RLS transactionnelle vérifiée : payeur Préfet de l'école = 1 souscription/1 transaction visibles ; DA non payeur même école = 0/0 ; Parent = 0/0 ; payeur autre école = 0/0. Test DA temporaire et lignes billing rollbackées.
- `/paiement/retour` et `/paiement/annule` sont ajoutées comme pages authentifiées ; aucun paramètre d'URL ou retour navigateur ne confirme une transaction.
- La protection checkout ajoute : origine retour HTTPS autorisée dans `KS_ALLOWED_ORIGINS`, URL d'annulation sur la même origine, quarantine pour une réponse HTTP 200 sans URL de session parseable, timeouts bornés.
- La fonction `estCheckoutBloque` interdit les doubles demandes en cas d'abonnement actif, tentative non expirée, absence de date d'expiration ou revue manuelle ; les états terminaux sont traités séparément.
- Tests unitaires du mapper et de six scénarios de blocage ; CI #245/#246/#247 SUCCESS.
- Le test E2E HTTP externe et le paiement marchand sandbox restent non exécutés (secret GitHub Lab et paramètres de compte OPT absents).
