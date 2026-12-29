# KING SCHOOL — recette des six chantiers de sécurité

État de départ vérifié en lecture seule le 29 décembre 2026. Ce document et les scripts associés sont des propositions de travail sur branche ; aucune migration n'est appliquée à Supabase live.

## 1. Cloisonnement de notes_log (P0)

- Préfet école A : peut lire les lignes A ; aucune ligne de B.
- Direction école A : peut lire les lignes A ; aucune ligne de B.
- Professeur A : lignes liées uniquement aux évaluations auxquelles il est affecté ; aucune ligne de B.
- Parent : aucun accès à notes_log.
- Profil inactif, école inactive ou contexte absent : accès refusé.
- Vérifier également l'accès direct REST, pas seulement l'interface.

Référence : `docs/propositions-schema/08_notes_log_tenant_scope.sql`.

## 2. Recette sécurité multi-écoles et par rôle (P0)

Créer deux écoles synthétiques A et B et des comptes synthétiques Préfet, Direction, Professeur, Parent lié et Parent non lié. N'utiliser aucune donnée réelle d'élève.

| Cas | Identité/contexte | Résultat attendu |
|---|---|---|
| Lecture élève | Préfet A → élève A | Autorisée |
| Lecture croisée | Préfet A → élève B | Refusée / zéro ligne |
| Gestion classe | Direction A → classe B | Refusée |
| Professeur | Professeur A → classes/matières affectées | Autorisée |
| Professeur hors affectation | Professeur A → classe non affectée | Refusée |
| Parent lié | Parent A → son enfant, données publiées | Autorisée |
| Parent non lié | Parent A → enfant d'une autre famille | Refusée |
| Parent brouillon | Parent lié → résultat non publié | Refusé |
| Compte désactivé | Tout rôle → opération sensible | Refusée |
| École suspendue | Tout rôle de l'école → opération sensible | Refusée |
| REST direct | JWT valide, SELECT/INSERT/UPDATE/DELETE | Même résultat que l'API métier |
| RPC | Fonction appelée sans rôle ou tenant valide | Refusée |
| Données privées | Téléphone / documents non autorisés | Non exposés |

Chaque ligne de recette doit enregistrer : utilisateur synthétique, école, ressource, opération, attendu, obtenu, preuve, commit/migration et testeur.

## 3. Trigger disciplinaire (P1)

- Directeur de discipline A : insertion d'une décision valide dans A.
- Directeur de discipline A : insertion dans B refusée.
- Autre rôle : insertion refusée.
- Incident non validé, période ou mesure d'une autre école : refus.
- Mise à jour limitée à la publication interne autorisée.
- Modification des champs immuables ou DELETE : refus.
- EXECUTE de la fonction trigger : réservé à postgres ; aucune exécution RPC par anon/authenticated.

Référence : `docs/propositions-schema/09_discipline_trigger_private_helpers.sql`.

## 4. Stockage privé des dossiers élèves (P1)

- Bucket `dossiers-eleves` : privé, jamais public.
- Types autorisés : JPEG et PDF ; limite proposée 10 MiB, à confronter à la limite globale du projet.
- Chemins sous `{etablissement_id}/...`.
- Accès via fonctions serveur authentifiées seulement ; aucune policy Storage large pour les clients.
- Préfet/Direction autorisés : fiche de leur école.
- Directeur administratif : fiche seulement, pas bulletin.
- Utilisateur d'une autre école, Parent non autorisé et visiteur anonyme : refus.
- Tester lecture, ajout, remplacement, suppression, et chemin tenant incorrect.

Référence : `docs/propositions-schema/10_private_storage_and_minimal_grants.sql`.

## 5. Privilèges SQL et avertissements Supabase (P2)

État observé : 10 alertes de policies SELECT permissives multiples ; privilèges TRUNCATE/REFERENCES/TRIGGER/MAINTAIN superflus et privilèges par défaut à rationaliser. Ne pas fusionner les 10 policies sans comparer leur logique métier : plusieurs paires distinguent lecture et gestion. Le script proposé ne retire que les privilèges non-CRUD et préserve les autorisations CRUD existantes, sous RLS.

Après migration :
- comparer les grants avant/après sur toutes les tables publiques ;
- vérifier que les parcours UI et les appels PostgREST nécessaires fonctionnent ;
- vérifier que anon/authenticated n'ont plus TRUNCATE, REFERENCES, TRIGGER ou MAINTAIN ;
- relancer Supabase Security/Performance/Health issues ;
- résoudre séparément chaque alerte de policies après revue de ses prédicats.

## 6. Preuve d'absence de service_role dans le bundle navigateur (P0)

La CI construit le frontend avec une valeur sentinelle réservée à la clé serveur, puis recherche cette valeur dans les assets publics. Si le répertoire de sortie n'est pas reconnu ou si aucun asset n'est inspecté, le job échoue au lieu de passer silencieusement. La preuve automatisée est complémentaire à une inspection du manifeste client et des fonctions serveur.

Le test n'imprime jamais la valeur sentinelle et ne lit pas les secrets réels du dépôt. Le fichier généré `src/integrations/supabase/client.server.ts` ne doit pas être modifié manuellement.

## Hors de ce lot

OmniRoute et OPT Gateway sont exclus comme demandé. Le schéma V2 des rôles multi-appartenances constitue un arbitrage séparé et n'est pas modifié ici.

## Limites de cette livraison

- Propositions SQL préparées, non appliquées au projet Supabase actif.
- Le bucket n'est pas encore provisionné.
- Les scénarios multi-écoles nécessitent des comptes synthétiques dans un environnement isolé.
- Le contrôle de bundle doit passer sur la CI GitHub avant de considérer le risque service_role comme levé.
- Aucune fusion dans `main`, aucun déploiement de production et aucune donnée réelle modifiée.
