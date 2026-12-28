# Feuille de route — KIN SCHOOL

Référence produit : Cahier des charges développeur V2.0 daté du 28 décembre 2026. Il remplace les clauses antérieures d’abonnement SaaS et de frais scolaires. Dépôt : `SCHOOLING-TECHNOLOGIES/King-School`, branche `main`.

## Architecture convenue

- Application web en français, mobile d’abord, Supabase pour PostgreSQL, Auth et Storage; GitHub pour le code et l’historique.
- Vercel héberge uniquement le frontend; les données et la logique backend métier restent sur Supabase. Les fonctions TanStack serveur encore présentes doivent migrer vers des fonctions Supabase avant un déploiement frontend statique.
- RLS par établissement et contrôles côté serveur. Aucun secret dans le navigateur.
- Le compte Ministère utilise le rôle `minedu_admin`, en lecture seule sur les statistiques agrégées.
- Le cumul permis est `admin` + `direction`; un seul rôle est actif à la fois.

## Phases 0 à 4 — périmètre de la synchronisation

- **Phase 0 — Reprise et fondations :** code principal rapproché de `main`; validations CI à remettre au vert.
- **Phase 1 — Accès et comptes :** comptes établissement, compte Ministère créé par la Plateforme, rôles cumulables dans les limites V2 et sélecteur d’un rôle actif; RLS multi-école à recetter sur un projet Supabase isolé.
- **Phase 2 — Élèves, classes et inscriptions :** dossiers, classes, parents liés, demandes d’inscription, contrôle des doublons, documents/photos privés. Les verrous transactionnels et le stockage Supabase restent à vérifier avant usage réel.
- **Phase 3 — Notes et bulletins :** notes manquantes distinctes de zéro, validation/publication, bulletin et résultat public par matricule/code présents. Une lecture Parent des bulletins publiés de ses enfants est maintenant raccordée au code serveur et au panneau Parent; la recette RLS distante reste à faire.
- **Phase 4 — Présences, conduite et justificatifs :** appels, journalisation et justificatifs présents. Le compte Parent peut maintenant lire les statuts de ses enfants dans les appels entièrement renseignés. Le schéma local ne comporte pas de marqueur explicite de clôture; le code masque donc une séance tant qu’un élève actif de la classe n’a pas de statut. La lecture Parent de conduite publiée reste à raccorder. Recette RLS avec comptes de test et deux écoles à faire.

Le code présent n’implique pas que les évolutions de schéma aient été appliquées au projet Supabase connecté. Les politiques RLS et permissions doivent être vérifiées avec des comptes de chaque rôle et au moins deux écoles avant mise en service.

## Phase suivante — moteur de contribution numérique

- Remplacer les anciens modules de frais scolaires et d’abonnement SaaS par une contribution annuelle de 5 USD par élève, répartie 3 USD SCHOOLING TECHNOLOGIES, 1 USD EquityBCDC et 1 USD à l’école.
- Gérer les échéances annuelle, semestrielle ou trimestrielle sans dérive d’arrondis; rattacher la référence de paiement à l’identifiant unique élève, école et année scolaire.
- Construire un adaptateur EquityBCDC en Sandbox. Le passage en production dépend de la convention signée et de la documentation API.
- Confirmer les paiements uniquement par webhook signé ou rapprochement bancaire validé, traiter chaque transaction de façon idempotente et garder un registre immuable avec contrepassations.
- Ne pas bloquer l’accès scolaire ni exposer les paiements nominaux au MINEDU-NC. Pas de collecte des frais scolaires ordinaires.
- Le pilote produit est gratuit pour dix écoles privées agréées volontaires; états d’école : `pilot`, `active`, `suspended`.

## État Supabase

Les scripts dans `docs/propositions-schema/` viennent de la conception précédente et ne doivent pas être appliqués : ils incluent un ancien modèle SaaS et des droits Parent remplacés. Les migrations existantes 0004–0006 et l’état du schéma distant doivent être inventoriés, puis rapprochés d’une proposition V2 cohérente avant toute application. Aucune migration distante n’est déclarée appliquée par cette feuille de route.

## État Vercel

Le `vercel.json` actuel redirige `/` vers le fichier Pilot 3 historique. Le build Kin School actuel produit encore un runtime TanStack serveur et ne constitue pas encore un frontend statique autonome. Retirer la redirection legacy et déployer le frontend après migration des endpoints serveur vers Supabase; ne pas déployer le backend métier sur Vercel.
