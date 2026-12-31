# KING SCHOOL — recette des six chantiers de sécurité

État de départ vérifié en lecture seule le 29 décembre 2026, puis recette en laboratoire le 30 décembre 2026. Les migrations décrites dans ce document ont été exécutées uniquement sur le projet Supabase Free `King School Security Lab` (`rwlauafxswyuxwortzeo`), jamais sur le projet actif.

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
| Parent lié | Parent authentifié → bulletins publiés des enfants reliés via `listerBulletinsPubliesParent` | Autorisée uniquement via cette fonction serveur ; pas d'accès direct aux tables brutes |
| Parent non lié | Parent authentifié → élève non relié dans `student_parents` | Aucun bulletin renvoyé par la fonction serveur |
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

## Résultats de la recette en laboratoire — 30 décembre 2026

Environnement : projet Supabase Free séparé, sans branche payante et sans copie des lignes de production. Seules les définitions de schéma, contraintes, fonctions, déclencheurs, policies et grants ont été reproduites. Le jeu de test contient 2 établissements fictifs et 14 identités synthétiques.

### Résultats par lot

| Lot | Résultat laboratoire | Limite avant clôture |
|---|---|---|
| 1. `notes_log` RLS | Policy tenant appliquée ; Préfet, Direction et professeurs affectés voient uniquement leur école ; discipline et parents n'ont pas accès au journal ; profil/école inactifs sans lignes. | Migration timestampée à intégrer puis validation en production après approbation. |
| 2. Matrice multi-écoles | 14 identités testées sur classes, matières, élèves, évaluations et journal ; aucun croisement A/B ; professeur non affecté, compte inactif et école inactive sans accès. | La fonction Parent authentifiée `listerBulletinsPubliesParent` a été revue dans le code, pas encore appelée de bout en bout dans le laboratoire. Les essais REST/RPC complets restent à finir. |
| 3. Trigger disciplinaire | Insertion valide réussie ; rôle incorrect, tenant incorrect et dépassement du capital rejetés ; modifications immuables et DELETE rejetés ; EXECUTE non accordé à anon/authenticated/service_role. | Intégrer la correction dans une migration et la déployer après approbation. |
| 4. Bucket privé | `dossiers-eleves` créé privé, 10 MiB, JPEG/PDF ; aucune policy directe sur `storage.objects`. Code serveur revu : authentification, rôles et périmètre école ; chemins préfixés par l'ID établissement. | Upload, téléchargement, remplacement et suppression de fichiers à tester de bout en bout sur les fonctions serveur ; vérifier les limites globales Storage. |
| 5. Grants et avertissements | 30 tables : zéro privilège existant TRUNCATE/REFERENCES/TRIGGER/MAINTAIN pour anon/authenticated. Les 10 chevauchements SELECT ont été consolidés en une policy SELECT par table, avec règles INSERT/UPDATE/DELETE séparées ; audit Supabase : zéro avertissement `multiple_permissive_policies` dans le laboratoire. | Les 8 droits par défaut non-CRUD détenus par `supabase_admin` restent hors d'atteinte du rôle `postgres` de ce projet géré. Ne pas tenter de contourner le propriétaire géré ; l'escalade fournisseur reste nécessaire. |
| 6. Bundle navigateur | CI #23 : 86 tests, build réussi, 22 assets inspectés, aucune sentinelle ni marqueur client admin trouvé. | Contrôle automatisé acquis pour le commit testé ; maintenir la vérification CI sur les PR. |

### Détails de tests et constats

- La matrice a utilisé 14 identités synthétiques : Préfet, Direction, professeur affecté et Directeur de discipline dans chaque école ; parents lié et non lié dans chaque école ; un compte inactif ; un professeur non affecté.
- Les profils Préfet, Direction et professeur affecté voient exactement les lignes de leur établissement et aucune ligne de l'autre établissement sur les tables testées.
- Les parents n'ont aucun accès direct aux tables brutes classes/matières/élèves/évaluations/notes_log. Le code serveur possède une fonction distincte qui ne renvoie que les bulletins publiés des enfants liés au parent. Ce comportement de cette fonction n'a pas encore été exécuté en test d'intégration.
- L'accès aux résultats publics par matricule + code est également séparé : empreinte du code, limitation de débit, école active et publication vérifiée ; seule la ligne de l'élève demandé est retournée. Revue statique du code, pas test dynamique.
- Les dix tables signalées initialement (classes, discipline_bands, discipline_measures, evaluations, matieres, notes, periodes_scolaires, student_changements, student_parents et students) possèdent désormais une seule policy SELECT permissive par rôle dans le laboratoire. Les prédicats lecture/gestion ont été comparés et les opérations d'écriture conservent des policies distinctes. La matrice de 14 identités a été rejouée avant/après la première consolidation, sans différence de lignes visibles ; la revue finale a retiré une policy dupliquée supplémentaire sur `periodes_scolaires`. Le dernier contrôle Supabase signale 0 `multiple_permissive_policies`.
- Les avis « foreign keys non indexées » et « index inutilisés » proviennent d'une base de test fraîchement créée et sans charge réelle ; ils nécessitent un workload représentatif avant toute optimisation.
- Le rôle géré `supabase_admin` conserve 8 privilèges par défaut non-CRUD (TRUNCATE, REFERENCES, TRIGGER, MAINTAIN pour `anon` et `authenticated`) que le rôle `postgres` du projet géré ne peut pas révoquer. Ce point est réservé à une opération du propriétaire/provider ; aucune tentative de contournement n'a été faite.
- Le contrôle bundle ne constitue pas à lui seul une revue exhaustive de chaque route serveur ; les handlers Storage ont également fait l'objet d'une revue statique.

## Limites restantes

- Les migrations de recette ont été appliquées au seul projet `King School Security Lab` ; aucune migration n'a été appliquée au projet Supabase actif.
- Les essais d'intégration Storage (upload/download/remplacement/suppression) et l'appel réel de la fonction Parent restent à exécuter.
- Les grants par défaut détenus par `supabase_admin` nécessitent une résolution propriétaire/provider. Les policies SELECT multiples, elles, sont résolues dans le laboratoire et documentées dans `docs/propositions-schema/11_consolidate_select_rls_policies.sql`.
- La PR reste en brouillon, non fusionnée ; aucun déploiement de production et aucune donnée réelle modifiée.


## Mise à jour du 30 décembre 2026 — identité multi-espaces et schéma applicatif

- Le modèle cible est désormais une identité unique avec des espaces attribués par établissement : `roles_attribues`. `user_roles` conserve le seul espace actif, et chaque changement est vérifié côté serveur par le rôle ET l'établissement.
- Parent peut coexister avec un espace professionnel dans la même école : Enseignant, DA, DE, DD, surveillant ou autre rôle établissement autorisé. Le cumul professionnel reste limité à DA + DE. Les droits Parent ne sont jamais fusionnés avec les droits professionnels.
- Le compte démarre par défaut dans l'espace établissement lorsque Parent est également attribué. Le sélecteur de « Mon compte » permet ensuite de passer à Parent ou à un autre établissement attribué. Les comptes dans plusieurs écoles restent séparés par `etablissement_id`.
- `student_parents` autorise plusieurs enfants pour une même identité sans plafond de cinq. Le test transactionnel de cinq enfants et les changements d'espace Parent/Enseignant/école ont réussi dans le Lab ; les lignes synthétiques ont été annulées par `ROLLBACK`.
- Le laboratoire a également reçu `matieres.domaine` et `students.details`, deux colonnes utilisées par le code applicatif mais absentes du schéma initial. Les migrations additives sont versionnées dans `supabase/migrations/`.
- Aucun changement n'a été appliqué au projet Supabase de production. Le parcours complet de switching dans l'interface doit encore être validé en Preview ; la validation SQL ne remplace pas ce test navigateur.
