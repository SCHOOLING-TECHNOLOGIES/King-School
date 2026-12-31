# Propositions de schéma — état et ordre de référence

Les scripts `01` à `07` sont des propositions historiques antérieures à la V2.0. Ils ne sont pas appliqués à Supabase et ne constituent plus un plan de migration valide.

Le script `02_roles_cumules.sql` est lui aussi historique : il ne représente plus le modèle Parent multi-espaces. **Ne pas l'exécuter.** Pour le modèle d'identité unique, de switching et d'espace Parent, la proposition actuelle est :
- `12a_app_role_enum_extend.sql` : ajoute les valeurs ENUM applicatives manquantes (`admin`, `minedu_admin`). À appliquer et COMMITTER séparément.
- `12b_multi_spaces_parent_and_matiere_domain.sql` : ajoute `roles_attribues`, ses contrôles et RPC de switching, et la colonne `matieres.domaine`.
- `12c_students_details_jsonb.sql` : ajoute la colonne JSONB `students.details` attendue par les fonctions d'inscription et de dossier élève.

## Référence fonctionnelle actuelle — V2.3

La règle produit complète et à jour est décrite dans [`docs/AMENDEMENT_CAHIER_DES_CHARGES_V2_3_2026-12-30.md`](../AMENDEMENT_CAHIER_DES_CHARGES_V2_3_2026-12-30.md). Elle formalise l’identité unique, la personnalisation « espaces et rôles », le rôle Parent complémentaire, le rattachement multi-enfants, le switching multi-écoles, ainsi que les critères de révocation et de contrôle inter-écoles. La V2.2 reste un jalon historique.

## Modèle actuel visé

- Une personne = un profil, un numéro de connexion et une authentification.
- `roles_attribues` conserve les rôles par établissement ; le rôle Parent peut coexister comme espace séparé avec Enseignant, DA, DE ou un autre rôle établissement autorisé.
- Le cumul professionnel reste limité à DA + DE. Parent peut s'ajouter au cumul DA + DE.
- `user_roles` conserve le seul espace actif, consommé par les contrôles et politiques existants. Le changement d'espace doit être vérifié côté serveur avec le rôle ET l'établissement.
- `student_parents` contient le rattachement réel des enfants à leur parent. Il n'y a pas de limite de cinq enfants par parent. Un Parent ayant des enfants dans plusieurs écoles possède un espace Parent par école et peut basculer entre eux.
- Un matricule ne doit jamais, à lui seul, autoriser l'accès ou la revendication d'un élève.

## Ordre et garde-fous

1. Comparer le schéma et les migrations de la base cible ; sauvegarder.
2. Appliquer `12a` et valider son commit avant `12b`.
3. Appliquer `12b`, puis `12c`, dans un projet de test isolé.
4. Vérifier le switch rôle/école, la révocation, l'isolation inter-écoles et les parcours Parent.
5. Préparer une migration versionnée et revue avant toute production.

Le projet King School Security Lab a reçu et testé les changements correspondants le 30 décembre 2026 : rôles applicatifs, espaces par établissement, `matieres.domaine` et `students.details`. Le projet Supabase de production n'a reçu aucune modification. Les propositions `12a` et `12b` restent une référence de travail, pas une autorisation de les exécuter en production.


## Documents élèves privés — migration Lab du 30 décembre 2026

- Migration versionnée : `supabase/migrations/20261230230749_documents_eleves_private_tenant.sql`.
- Appliquée au seul projet `King School Security Lab` : crée `documents_eleves`, ses clés étrangères composites par établissement, sa contrainte de chemin tenant-aware, ses index et l'accès exclusif à `service_role`.
- RLS est activée sans policy directe et les privilèges `anon/authenticated` sont révoqués, car les lectures/écritures passent par les handlers TanStack authentifiés utilisant `supabaseAdmin`.
- Le projet Supabase de production n'a pas été modifié : la table et le bucket `dossiers-eleves` y sont toujours absents. Voir `docs/tests/RECETTE_STORAGE_DOCUMENTS_TENANT_LAB_2026-12-30.md`.

### Recette de stockage privée

La recette détaillée est dans `docs/tests/RECETTE_STORAGE_DOCUMENTS_TENANT_LAB_2026-12-30.md`. Les sept chemins malformés testés en transaction sont rejetés (7/7), la contrainte composite empêche de rattacher un document à un élève/classe d'un autre établissement, et la transaction de test est annulée. Les CI #68 et #69 (tests, build, vérification des assets navigateur) sont passées.

**Production : inchangée.** Le Lab possède la table `documents_eleves` et le bucket privé ; en production, la table et le bucket sont toujours absents. Ne pas appliquer cette migration ni provisionner le bucket en production sans revue de déploiement et validation explicite.

### Privilèges SQL minimaux pour les documents

La migration complémentaire `supabase/migrations/20261230231504_documents_eleves_service_role_minimal_crud.sql` retire les privilèges superflus à `service_role` sur `documents_eleves` et ne conserve que SELECT/INSERT/UPDATE/DELETE. La vérification dans le Lab confirme TRUNCATE, REFERENCES, TRIGGER et MAINTAIN refusés, sans droit direct pour `anon/authenticated`. Cette migration est appliquée au Lab uniquement.


## Inscriptions en ligne — migration dédiée Lab (31 décembre 2026)

Les scripts historiques 06_inscriptions_en_ligne.sql et 07_dossier_et_bulletin.sql ne doivent pas être exécutés tels quels. Leur périmètre a été repris dans une migration ciblée, adaptée aux handlers actuels et sans recréer documents_eleves :

- migration versionnée : supabase/migrations/20261230233257_inscriptions_online_secure_tenant.sql ;
- appliquée uniquement au projet King School Security Lab ;
- crée demandes_inscription, acces_resultats, tentatives_publiques et les deux RPC privés ;
- RLS activée sans policy directe ; aucune permission de lecture/écriture accordée à anon ou authenticated ;
- service_role reçoit seulement SELECT/INSERT/UPDATE sur les tables métier ; la table de limitation est accessible uniquement par le RPC ;
- la fonction d'acceptation vérifie le rôle actif, l'établissement et l'année scolaire de la classe choisie ;
- les chemins photo et la liaison d'élève sont cloisonnés par établissement.

Les tests SQL transactionnels du 31 décembre ont validé le dépôt/acceptation, le matricule, le transfert de dossier/photo, le code de résultats, le journal, les refus inter-écoles/acteur inactif/année incorrecte, 8 chemins invalides, la FK inter-tenant et la limite de tentatives. Les tests ont été annulés par ROLLBACK ; aucun enregistrement de recette ne subsiste.

Le code applicatif filtre désormais les reprises de demande et les recherches d'élèves/classes par établissement. La recette détaillée est dans docs/tests/RECETTE_INSCRIPTIONS_LAB_2026-12-31.md.

**Limites :** l'E2E HTTP authentifié des handlers reste à faire faute de Preview/staging relié au Lab. La migration n'a pas été appliquée à la production ; Vercel n'a pas été touché. L'issue #7 reste ouverte jusqu'à la recette HTTP et la revue de déploiement.


## Synchronisation de l'historique Supabase — 31 décembre 2026

La référence de vérité pour les migrations déjà appliquées est `supabase_migrations.schema_migrations`, pas les anciens noms de fichiers. L'historique du projet principal contient 13 versions appliquées ; les fichiers Git ont été réalignés sur leurs versions à 14 chiffres et sur le SQL enregistré par Supabase. Les anciennes entrées mal nommées (préfixes à 8 chiffres ou horodatages différents) ont été retirées afin d'éviter des migrations rejouées ou ignorées.

Le Security Lab a 6 migrations supplémentaires de préparation produit et de sécurité. Les 6 fichiers de la branche reprennent maintenant leurs versions et leur SQL enregistrés dans le Lab. Les migrations de bootstrap propres au laboratoire (création du jeu synthétique et consolidation initiale) ne sont pas des migrations produit et restent hors du dossier versionné.

Le contrôle `scripts/check-supabase-migration-files.mjs` est exécuté par GitHub Actions pour empêcher le retour de noms non conformes ou de versions dupliquées.

Rapport détaillé : `docs/tests/RECETTE_MIGRATIONS_HISTORY_SYNC_2026-12-31.md`.

**Important :** cette opération corrige uniquement les fichiers Git de la branche de travail. Aucune migration, commande `migration repair`, écriture Auth, ou modification de schéma n'a été exécutée sur Production. Les 6 migrations ajoutées après l'historique principal restent candidates dans la PR et ne doivent pas être déployées sans validation/approbation.


## Avertissements de policies SELECT — migration candidate

Le contrôle Production en lecture seule confirme encore 10 avertissements `multiple_permissive_policies` sur les policies de lecture et de gestion. Le Laboratoire a déjà exécuté la consolidation versionnée `20261230000006_security_lab_consolidate_select_policies` : les prédicats SELECT sont regroupés sans retirer les contrôles d'accès, et des policies INSERT/UPDATE/DELETE distinctes sont recréées selon les mêmes fonctions de périmètre. La vérification du Lab ne remonte plus de doublons de policies (seul l'avertissement Auth lié au plan Free demeure).

Le SQL de cette migration Lab est désormais versionné comme candidate dans cette PR sous `supabase/migrations/20261230000006_security_lab_consolidate_select_policies.sql`. Il n'a pas été appliqué à Production. La Production continue donc de remonter 10 warnings jusqu'à approbation et déploiement contrôlé.
