# Schéma Supabase — moteur de contribution V2

Ce document transforme les décisions du Cahier des charges V2.0 et les précisions du propriétaire du produit en demande de schéma. Il n’est ni une migration SQL ni la preuve d’un changement déjà appliqué. L’équipe Lovable doit d’abord inspecter le projet Supabase connecté, ses migrations et ses politiques RLS, puis préparer une migration coordonnée et testable.

## Modèle économique validé

- Montant annuel de référence : 5,00 USD par élève et par année scolaire.
- Répartition annuelle : 3,00 USD pour SCHOOLING TECHNOLOGIES, 1,00 USD pour EquityBCDC, 1,00 USD pour l’établissement concerné.
- La contribution est rattachée à une référence opaque et non devinable liée à l’école, à l’élève et à l’année scolaire. Ne jamais utiliser le matricule seul comme référence de paiement.
- Échéances autorisées : annuelle (5,00), semestrielle (2,50 + 2,50), trimestrielle (1,67 + 1,67 + 1,66). Les allocations cumulées doivent rester exactement 3,00 / 1,00 / 1,00, avec une règle d’arrondi déterministe.
- Aucun encaissement, solde ou reçu des frais scolaires ordinaires. Aucun abonnement SaaS d’établissement, aucune offre Essentiel/Pro/Premium, aucun plafond commercial et aucun verrou `read_only`.
- Le pilote de produit est gratuit pour dix établissements privés agréés volontaires. Les statuts d’établissement prévus sont `pilot`, `active` et `suspended`; une contribution impayée ne doit jamais bloquer l’accès aux données scolaires existantes.

## Entités à préparer

1. `contribution_policies` : établissement, année scolaire, niveau éventuel, référence de base légale, montant de référence, devise, calendrier, dates d’effet et d’expiration, état et auteur de validation.
2. `student_payment_references` : identifiant aléatoire opaque, établissement, élève, année scolaire, état actif/révoqué; unicité sur élève + établissement + année.
3. `contribution_obligations` : référence, échéances, montant dû, exemptions autorisées, cumul reçu et état `pending` / `partial` / `paid` / `exempt`.
4. `bank_transactions` : identifiant banque unique, référence opaque, montant, devise, canal, horodatage, signature vérifiée et état de traitement. Ne pas conserver de données bancaires sensibles inutiles.
5. `allocation_ledger` : écritures immuables par transaction et bénéficiaire (`schooling_technologies`, `equity_bcdc`, `school`), montants et contrepassation éventuelle.
6. `settlement_batches` : lots de rapprochement/règlement, bénéficiaire, montant total, référence bancaire, dates et état de rapprochement.

## Autorisations et RLS

- Toutes les lignes propres à une école portent `etablissement_id` et sont isolées par les fonctions/politiques actuelles de tenant. Une école ne lit ni ne modifie les données d’une autre.
- Le parent ne peut consulter que l’état de contribution et les échéances de ses propres enfants, via les liens `student_parents` vérifiés côté serveur. Il ne lit jamais les transactions bancaires brutes ni le registre global des allocations.
- Le Préfet et le Directeur administratif voient le statut et les échéances nécessaires pour leur école; ils ne peuvent pas confirmer un paiement à la place de la banque.
- Le MINEDU-NC n’accède qu’à des statistiques agrégées anonymes, avec seuil de confidentialité, sans identifiant élève, référence de paiement ou donnée bancaire.
- Le webhook et le rapprochement utilisent des fonctions serveur à privilèges limités (`service_role` uniquement). Aucun secret bancaire dans le navigateur ou le dépôt.
- Le journal métier est append-only. Les transactions et allocations ne sont jamais supprimées ou modifiées silencieusement; les corrections sont des contrepassations auditées.

## Confirmation, idempotence et exploitation

- Le fournisseur cible nommé dans V2 est EquityBCDC. Utiliser un adaptateur `BankPaymentProvider` en Sandbox derrière `CONTRIBUTIONS_ENABLED=false` jusqu’à signature de la convention et réception de la documentation API officielle.
- Une capture d’écran, un reçu téléversé ou une déclaration utilisateur ne change jamais l’état en `paid`.
- Seul un webhook EquityBCDC à signature vérifiée ou un rapprochement bancaire approuvé côté serveur peut confirmer le règlement.
- Une contrainte unique sur `bank_tx_id` et une transaction DB atomique doivent empêcher toute double allocation lors d’un webhook renvoyé.
- Un montant ou une devise incorrecte est rejeté/quarantainé; l’obligation reste inchangée. Chaque échec significatif est journalisé sans stocker de secret.
- Vérifier les arrondis, les paiements partiels, exemptions, remboursements/contrepassations, rapprochements, liens parents, deux écoles et accès MINEDU sur un projet Supabase de test avant activation.

## État actuel

Les scripts `docs/propositions-schema/01` à `07` proviennent du modèle antérieur. Ils ne sont pas la migration V2, n’ont pas été appliqués au projet Supabase et ne doivent pas être exécutés. Ils comprennent l’ancien modèle d’abonnements et des hypothèses désormais remplacées. Ne pas appliquer les migrations 0004–0006 ou ces propositions sans comparer d’abord l’état distant et produire un plan de migration V2 sauvegardé.
