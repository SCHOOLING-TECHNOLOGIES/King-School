# Phase 4 — proposition de schéma SQL et droits RLS

**À valider avant tout code Phase 4.** Les noms ci-dessous utilisent le préfixe `ks3_` pour cohabiter avec le schéma existant.

## Périmètre métier

- Les abonnements facturent uniquement l’accès SaaS aux **Établissements** ou aux **Parents**.
- Aucun frais scolaire, minerval ou paiement dû à l’école n’est créé ou encaissé par ce module.
- Les quotas gratuits et payants sont configurables et comptabilisés côté serveur, jamais par un compteur modifiable par le navigateur.
- FlexPay RDC est isolé derrière une interface fournisseur. En développement, le fournisseur `mock` simule le paiement. Les secrets et la clé `service_role` restent côté serveur.

## Tables proposées

### `ks3_subscription_plans`

Catalogue des offres : `id`, `code` unique, `audience` (`school` ou `parent`), `name`, `price_minor`, `currency`, `billing_period`, `active`, `created_at`. Le montant est en unité mineure (p. ex. centimes) pour éviter les arrondis flottants. Les offres ne contiennent aucun frais scolaire.

### `ks3_subscriptions`

Abonnement d’un seul titulaire : `id`, `school_id` nullable, `school_subscriber_user_id` nullable, `parent_user_id` nullable, `plan_id`, `status` (`trial`, `active`, `past_due`, `cancelled`, `expired`), `current_period_start`, `current_period_end`, `cancel_at_period_end`, `provider`, `provider_customer_ref`, `provider_subscription_ref`, `created_at`, `updated_at`. Une contrainte impose exactement un titulaire — école ou parent. Pour une école, `school_subscriber_user_id` doit être un membre ayant le rôle `pref`; seul ce Préfet peut consulter ou gérer son abonnement. Pour un Parent, `parent_user_id` est le titulaire. Des index uniques partiels empêchent deux abonnements actifs concurrents pour le même titulaire et la même audience.

### `ks3_quota_definitions`

Catalogue des limites : `id`, `code` unique (p. ex. `students`, `classes`, `receipts`, `exports`, `kin_assistant`), `audience`, `free_limit` (nombre ou `NULL` pour illimité), `period` (`lifetime`, `month`, `school_year`), `active`, `updated_at`. Ces règles sont globales au produit; les exceptions approuvées peuvent être stockées dans une table de dérogations réservée au serveur.

### `ks3_quota_usage`

Compteur par titulaire, quota et période : `id`, `school_id` nullable, `parent_user_id` nullable, `quota_id`, `period_start`, `period_end`, `used`, `updated_at`, avec unicité du titulaire + quota + période. Seule une fonction serveur atomique peut incrémenter ce compteur après avoir verrouillé la ligne et contrôlé la limite de l’offre active.

### `ks3_flexpay_transactions`

Journal financier SaaS append-only : `id`, `subscription_id`, `provider` (`mock` ou `flexpay`), `provider_event_id`, `idempotency_key`, `amount_minor`, `currency`, `status` (`pending`, `succeeded`, `failed`, `refunded`), `signature_verified`, `created_at`, `processed_at`. Unicité sur `(provider, provider_event_id)` et sur `idempotency_key` garantit que les répétitions du webhook ou de la requête ne débitent ni n’activent deux fois. Ne pas stocker les numéros de carte, secrets, jetons, ni le contenu brut complet du webhook.

### `ks3_webhook_receipts`

Protection anti-rejeu : `id`, `provider`, `provider_event_id`, `payload_hash`, `received_at`, `processed_at`, `result`. Unicité `(provider, provider_event_id)`. Cette table ne conserve que l’empreinte et le résultat minimal nécessaires à l’idempotence.

## Matrice des droits RLS

| Rôle / acteur | Offres | Abonnement | Quotas | Transactions FlexPay | Webhooks / paramètres |
|---|---|---|---|---|---|
| Préfet (titulaire exclusif de l’école) | Lire les offres actives | Lire l’abonnement de son école; demander un changement via fonction serveur | Lire les quotas de son école | Historique assaini de son école en lecture seule | Aucun accès |
| Autres rôles de l’établissement | Lire les offres publiques seulement si nécessaire à l’écran | Aucun accès | Aucun accès | Aucun accès | Aucun accès |
| Parent titulaire | Lire les offres actives | Lire son propre abonnement; demander un changement via fonction serveur | Lire ses propres quotas | Historique assaini de son compte en lecture seule | Aucun accès |
| Ministère | Aucun accès nominatif | Aucun accès | Aucune donnée nominative | Aucun accès | Aucun accès; statistiques agrégées/anonymisées seulement via vues dédiées |
| Edge Function / serveur de confiance | Lire le catalogue | Créer et mettre à jour après authentification du titulaire | Consommer atomiquement et calculer les limites | Écrire les événements validés | Vérifier signature, horodatage et anti-rejeu; seul acteur autorisé |
| Administrateur produit | Gérer par outil serveur dédié | Assistance tracée, sans accès client implicite | Gérer définitions et dérogations par outil serveur | Lecture d’audit selon politique interne | Gérer les secrets dans le gestionnaire de secrets, jamais dans les tables |

## Règles de sécurité à traduire en politiques

1. `SELECT` d’un parent est limité à `parent_user_id = auth.uid()`; celui d’un établissement exige un rôle d’établissement sur le même `school_id`.
2. `INSERT`, `UPDATE` et `DELETE` directs depuis `anon`/`authenticated` sont refusés pour compteurs, transactions et reçus webhook. Les mutations passent par des fonctions `SECURITY DEFINER` étroites ou des Edge Functions avec validation d’identité et `search_path` fixé.
3. Un webhook FlexPay n’est accepté qu’après validation cryptographique de la signature, de son horodatage et de l’identifiant d’événement. Les événements rejoués sont idempotents.
4. Les parents n’accèdent jamais aux données d’abonnement ou de paiement des écoles, et inversement.
5. Les rôles scolaires ne reçoivent aucun droit sur le registre FlexPay ni sur les frais scolaires via ce module.
6. Les limites sont vérifiées côté serveur au moment de l’action (inscription, création de classe, reçu, export, Kin Assistant), y compris en cas de requêtes concurrentes.

## Validation demandée

Valider ou corriger ces trois choix avant l’implémentation :

1. **Titulaire Établissement** : le Préfet uniquement. Confirmé par le propriétaire du projet.
2. **Périodicité** : mensuelle ou trimestrielle par offre; les prix restent paramétrables.
3. **Historique parent** : le titulaire Parent voit ses propres paiements SaaS; aucun autre membre de sa famille ne les voit.

La migration Supabase réelle n’est pas incluse dans cette proposition et n’a pas été exécutée.
