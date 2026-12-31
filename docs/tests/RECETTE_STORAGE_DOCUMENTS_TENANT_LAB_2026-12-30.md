# KING SCHOOL — Recette des documents privés et du confinement des chemins Storage

**Date :** 30 décembre 2026  
**Projet exécuté :** Supabase Security Lab — \`rwlauafxswyuxwortzeo\`  
**Projet de production :** \`movysiygwvockkgxamof\` — lecture seule, aucune écriture  
**Branche :** \`security/fixes-nonintegrations-2026-12-29\`

## 1. Écart constaté

Les handlers TanStack de dossiers utilisaient \`public.documents_eleves\`, mais cette table était absente à la fois du Lab et du projet de production. Le bucket \`dossiers-eleves\` était déjà provisionné dans le Lab, mais absent en production.

La fonctionnalité de documents ne pouvait donc pas être considérée comme prête en production. Le correctif a été appliqué au seul Lab et préparé dans la branche GitHub ; aucun objet Storage n'a été créé, copié ou supprimé.

## 2. Migration appliquée au Lab

Migration Supabase Lab : **\`20261230230749_documents_eleves_private_tenant\`**  
Fichier versionné dans GitHub : \`supabase/migrations/20261230230749_documents_eleves_private_tenant.sql\`.

La table contient :
- identité du document et horodatage ;
- établissement, élève, classe et année scolaire ;
- type restreint à \`fiche\` ou \`bulletin\` ;
- chemin Storage relatif ;
- auteur nullable.

Garde-fous :
- clé étrangère composite \`(student_id, etablissement_id)\` vers le même élève et la même école ;
- clé étrangère composite \`(classe_id, etablissement_id)\` vers la même classe et la même école ;
- unicité élève + classe + année + type, correspondant à la cible de l'upsert applicatif ;
- contrainte du chemin : préfixe obligatoire de l'établissement, segments canoniques, sans chemin absolu, segments \`.\` / \`..\`, double slash ou antislash ;
- index des clés étrangères et des filtres réellement utilisés par les handlers.

La table a RLS activée, aucune policy directe, aucun privilège \`anon\` ou \`authenticated\`, et les droits nécessaires sont accordés à \`service_role\` uniquement. Cette conception correspond aux handlers serveur qui utilisent \`supabaseAdmin\` après authentification et vérification du rôle/établissement.

## 3. Tests SQL transactionnels exécutés

Tous les essais ci-dessous ont été faits dans une transaction avec \`ROLLBACK\`.

| Test | Résultat |
| --- | --- |
| Insertion d'un document dans son établissement | PASS |
| Deuxième upsert avec la même clé élève/classe/année/type | PASS — une seule ligne conservée |
| Chemin Storage préfixé par une autre école | Refus par CHECK |
| Élève/classe d'une école avec \`etablissement_id\` d'une autre école | Refus par clé étrangère composite |
| RLS activée | PASS |
| Policy directe sur \`documents_eleves\` | 0 |
| SELECT \`anon\` | Refusé |
| SELECT/INSERT/UPDATE/DELETE \`authenticated\` | Refusés |
| Droits CRUD \`service_role\` | Présents |

Après le rollback :
- \`documents_eleves\` contient 0 ligne ;
- aucun fichier Storage de test n'a été ajouté ;
- le bucket reste privé, limité à 10 MiB et aux MIME \`image/jpeg\` / \`application/pdf\`.

## 4. Durcissement du code serveur

Nouveau helper : \`src/lib/chemin-storage.ts\`, fonction \`cheminStorageDansEtablissement\`.

Il vérifie que le chemin est sous le préfixe exact de l'établissement, avec des segments non vides et canoniques. Les handlers utilisent désormais l'établissement actif lorsqu'ils :
- lisent une photo ou un document ;
- suppriment une ancienne photo ou un ancien document ;
- récupèrent les anciens documents d'un élève avant remplacement ;
- recherchent les noms d'élèves associés à la liste des documents.

Le chemin généré par \`rangerDocument\` est vérifié avant l'upload. La contrainte SQL de \`documents_eleves.chemin\` ajoute une défense en profondeur si une ligne mal formée était envoyée par un autre chemin applicatif.

Tests Vitest ajoutés : \`src/test/storage-chemin.test.ts\`. Ils couvrent les chemins valides, le préfixe d'une autre école, les traversées, chemins absolus, doubles séparateurs, antislashs, caractères encodés et valeurs anormales.

## 5. Storage — ce qui reste non testé

Le bucket Lab reste privé, avec RLS sur \`storage.objects\` et aucune policy directe. Les privilèges SQL seuls ne permettent donc pas à \`anon/authenticated\` d'accéder directement aux objets. Il ne faut pas ajouter de policy large pour faire disparaître l'alerte du linter.

**Non exécuté en E2E :** octets réels d'upload JPEG/PDF, lecture/téléchargement, remplacement (upsert) et suppression via les handlers serveur. Ils nécessitent un appel HTTP authentifié de l'application reliée au Lab. La présente recette valide les chemins, contraintes SQL, droits et filtres du code, pas le transport réel des fichiers.

## 6. État comparé des projets

| Élément | Lab | Production |
| --- | --- | --- |
| Table \`documents_eleves\` | Créée par migration ci-dessus ; 0 ligne après rollback | Absente |
| Bucket \`dossiers-eleves\` | Présent, privé, 10 MiB, JPEG/PDF | Absent |
| RLS \`storage.objects\` | Activée, 0 policy directe | Activée, 0 policy directe |
| \`matieres.domaine\` | Présente depuis la migration des espaces Parent | Absente |
| \`demandes_inscription\` | Absente | Absente |

L'absence de \`demandes_inscription\` est un écart distinct qui concerne les handlers d'inscription en ligne. Il est consigné comme prochain travail de schéma ; aucune table n'a été créée pour ce module dans cette passe.

**Production : inchangée.** Aucune table, policy, migration, Auth, bucket, donnée ni objet n'a été modifié sur le projet de production.

## 7. Suites nécessaires

1. Exécuter les tests Vitest et la CI sur le HEAD contenant ces changements.
2. Préparer une recette HTTP authentifiée sur un environnement relié au Lab pour upload, lecture, remplacement et suppression, avec scénarios négatifs inter-écoles.
3. Traiter séparément le schéma manquant de \`demandes_inscription\` et le bucket/table manquants de production, avec vérification et approbation explicite avant toute migration production.
4. Refaire les advisors après les premiers scénarios réels ; les avis « unused index » du nouveau tableau sont attendus tant qu'aucun document réel n'a encore sollicité ces index.

Ce document ne vaut ni validation E2E complète, ni autorisation de fusion ou de migration en production.


## 8. Complément de vérification — 30 décembre 2026

Une deuxième passe transactionnelle a complété le contrôle des contraintes de chemin. Les sept formes ci-dessous ont toutes été rejetées (7/7) :

1. chemin absolu ;
2. segment de traversée \`..\` ;
3. double slash ;
4. segment \`.\` ;
5. antislash ;
6. espace dans un segment ;
7. tentative encodée \`%2e%2e\`.

Les tentatives ont utilisé une fiche élève/classe valide du Lab et ont été annulées par \`ROLLBACK\`. Aucun enregistrement temporaire ni objet Storage n'a été conservé.

### CI GitHub

Deux exécutions GitHub Actions sur cette passe sont terminées avec succès :

- **CI #68** — validation du correctif des handlers et du helper tenant-aware ;
- **CI #69** — validation du commit de migration \`documents_eleves_private_tenant\`.

Les étapes tests, compilation et vérification d'absence de secret serveur dans les assets navigateur ont réussi sur ces commits.

Ces validations ne remplacent pas le test d'upload/téléchargement HTTP avec une session réelle. Cette dernière partie reste bloquée tant qu'un environnement applicatif Preview/staging connecté au Lab n'est pas disponible.


## 9. Durcissement des privilèges SQL — 31 décembre 2026

Une migration complémentaire a été appliquée au Lab :

- Version : `20261230231504`
- Fichier : `supabase/migrations/20261230231504_documents_eleves_service_role_minimal_crud.sql`
- `service_role` conserve uniquement SELECT, INSERT, UPDATE et DELETE sur `documents_eleves`.
- TRUNCATE, REFERENCES, TRIGGER et MAINTAIN sont explicitement refusés à `service_role`.
- `anon` et `authenticated` n'ont aucun droit de lecture ou d'écriture ; RLS reste activée, sans policy directe.

Vérification SQL après migration : les huit privilèges correspondent à l'état attendu et la table contient toujours zéro ligne. Aucun objet Storage ni fixture n'a été créé.

La migration est aussi versionnée dans GitHub ; elle n'est pas appliquée à la production.
