# Rapport d'exécution — recette sécurité KING SCHOOL

**Identifiant de recette :** `KS-QA-20261230-0658-X8DDUK`  
**Date :** 30 décembre 2026 (Africa/Kinshasa)  
**Statut :** PARTIELLEMENT VALIDÉ — contrôles RLS réussis, recette applicative et stockage à compléter  
**Projet Supabase utilisé :** `King School Security Lab` — `rwlauafxswyuxwortzeo` (Free, ACTIVE_HEALTHY)  
**Projet de production :** `King School` — `movysiygwvockkgxamof` (lecture seule pendant cette recette)  
**Code audité :** branche `security/fixes-nonintegrations-2026-12-29`, HEAD avant enregistrement de ce rapport : `3142844093b9c58a1beff5daf26d8d6155b1c5bf`.

## 1. Périmètre et précautions

Cette recette a été exécutée sur le projet Supabase Free de laboratoire avec des comptes, établissements, élèves, notes et évaluations synthétiques. Aucun compte, élève, document ou contenu de production n'a été copié dans le laboratoire.

Aucune migration, écriture, suppression, politique RLS ou modification de Storage n'a été appliquée au projet de production. Les interrogations de schéma production étaient strictement en lecture seule.

Les essais d'écriture négatifs du laboratoire étaient entourés de transactions avec `ROLLBACK`. Aucun fichier de test n'a été laissé dans Storage.

## 2. Résultats de la matrice RLS

Les sessions SQL ont été exécutées sous le rôle PostgreSQL `authenticated`, avec le claim `request.jwt.claim.sub` de chaque compte synthétique. Les résultats observés :

| Identité synthétique | Résultat observé | Attendu | Verdict |
|---|---|---|---|
| Direction école A (user 1) | 1 élève A, 1 journal de notes A, 1 évaluation A | Données école A uniquement | PASS |
| Professeur école A (user 3) | 1 élève A, 1 journal A, 1 évaluation A | Périmètre école/affectation | PASS |
| Discipline école A (user 4) | 1 élève A, aucun journal de notes, aucune évaluation | Pas d'accès aux notes | PASS |
| Parent école A (user 5) | Aucun élève/journal/évaluation direct ; 1 lien parent-enfant | Données via service Parent contrôlé | PASS |
| Direction école B (user 7) | 1 élève B, 1 journal B, 1 évaluation B | Données école B uniquement | PASS |
| Professeur école B (user 9) | 1 élève B, 1 journal B, 1 évaluation B | Périmètre école/affectation | PASS |
| Parent école B (user 11) | Aucun élève/journal/évaluation direct ; 1 lien parent-enfant | Données via service Parent contrôlé | PASS |
| Direction inactive école A (user 13) | École courante NULL, zéro ligne métier | Zéro accès | PASS |
| Professeur supplémentaire école A (user 14) | École A connue, aucune ligne élève/note/évaluation | Zéro accès sans affectation | PASS |

**Synthèse RLS : 9 profils testés, 9 comportements conformes au périmètre attendu.** Les lignes vues pour A et B sont restées isolées.

### Relation Parent / enfant

Quatre contrôles de relation ont été exécutés :
- Parent A → son enfant : relation trouvée.
- Parent A → enfant de B : relation absente.
- Parent B → son enfant : relation trouvée.
- Parent B → enfant de A : relation absente.

**4/4 résultats conformes.** Le rôle Parent ne lit pas directement `public.students`, `public.evaluations` ou `public.notes_log`. Le code applicatif prévu passe par `listerBulletinsPubliesParent` dans `src/lib/resultats.functions.ts`, qui exige une session authentifiée, vérifie le rôle Parent, filtre les liens par compte et établissement, puis ne renvoie que les périodes publiées de l'année scolaire active.

La page de résultats Parent appelle bien cette fonction dans `src/components/resultats/resultats-panel.tsx`.

**Limite :** cette fonction TanStack Start n'a pas été appelée par HTTP dans un environnement Preview. Le contrôle de la route serveur est donc une revue statique et une vérification SQL des données de relation, pas une recette d'intégration complète. Le laboratoire contient des périodes marquées publiées mais la table `public.notes` est vide : aucun montant de moyenne, rang ou bulletin réel ne peut être validé avec les fixtures actuelles.

## 3. Essais négatifs d'écriture

| Opération directe sous `authenticated` | Résultat de la base | Verdict |
|---|---|---|
| INSERT `public.notes_log` | Refus : privilège INSERT absent | PASS — écriture directe bloquée |
| INSERT `storage.objects` dans `dossiers-eleves` | Refus : aucune policy Storage ne l'autorise | PASS — accès direct bloqué |

Après les essais : `public.notes_log` conserve ses 2 lignes synthétiques ; `storage.objects` conserve 0 objet. Aucun changement persistant.

## 4. Storage — état et opérations non encore validées

Configuration du bucket observée :
- `dossiers-eleves`
- privé (`public = false`)
- limite 10 MiB
- types autorisés : `image/jpeg` et `application/pdf`
- RLS activée sur `storage.objects`
- aucune policy Storage directe (0 policy).

Cette absence de policy est cohérente avec la conception proposée dans `docs/propositions-schema/10_private_storage_and_minimal_grants.sql` : les fichiers doivent être manipulés côté serveur par le client privilégié, après authentification et vérification du rôle, de l'établissement, du document et du chemin préfixé par l'établissement.

**NON TESTÉ en E2E :** upload, lecture/téléchargement, remplacement (upsert) et suppression via les handlers applicatifs. Aucun endpoint n'est actuellement déployé comme Supabase Edge Function dans le projet Lab (`list_edge_functions = []`). Les handlers visibles dans le dépôt sont des fonctions serveur TanStack ; ils nécessitent un déploiement Preview de l'application relié au Lab. L'absence de policy publique ne doit pas être corrigée par une policy large : cela exposerait les objets.

## 5. Écart de schéma à traiter avant validation complète des bulletins

Lors de la première introspection de cette recette, `public.matieres.domaine` était absent du Lab et de la production. Depuis, la migration `20261230061409_school_spaces_parent_prof_and_bulletin_domain` a ajouté cette colonne dans le seul Lab. Le code de `src/lib/bulletins.functions.ts` peut donc retrouver ce champ dans le Lab ; la colonne reste absente en production et doit être traitée dans une migration future après revue et approbation.

La page Parent courante utilise `listerBulletinsPubliesParent`, dont le calcul de période sélectionne `id, nom, coefficient` et ne requiert pas cette colonne.

## 6. Alertes Supabase au moment de la recette

### Laboratoire
- Avertissement Auth : protection contre les mots de passe compromis désactivée.
- Deux avis informatifs RLS activée sans policy sur `ks3_flexmobile_webhook_receipts` et `student_counters`.

### Production
- Contrôle sécurité terminé.
- Deux avis informatifs du même type sur `ks3_flexmobile_webhook_receipts` et `student_counters`.
- Aucun avertissement « leaked password protection disabled » n'a été remonté par le contrôle sécurité production exécuté.

## 7. Conclusion et conditions de clôture

**Validé :** isolement inter-écoles, périmètres des rôles testés, compte inactif, restriction Parent par liens, refus d'écriture directe dans `notes_log`, refus d'accès direct à Storage.

**À faire avant de déclarer la recette complète :**
1. Corriger ou aligner le décalage `matieres.domaine` entre code et schéma, sur une branche/migration Lab d'abord.
2. Déployer une Preview de l'application sur le projet Lab et appeler réellement `listerBulletinsPubliesParent` sous Parent A, Parent B, mauvais enfant et période non publiée.
3. Ajouter des notes synthétiques réversibles au Lab, publier/non-publier une période et vérifier que seuls les bulletins publiés du ou des enfants liés sont servis.
4. Via les handlers applicatifs Preview, exécuter upload, lecture, remplacement et suppression d'un fichier JPEG/PDF de test ; prouver les refus d'un mauvais rôle, d'un compte inactif, d'un autre établissement, d'un mauvais type MIME et d'un fichier trop volumineux.
5. Refaire les contrôles Supabase et la CI, puis documenter la clôture.

**Aucun déploiement, fusion de PR, migration de production ou changement d'Auth de production n'a été réalisé.** La PR #6 demeure ouverte et en brouillon.

---
Rapport généré depuis les résultats d'exécution du 30 décembre 2026. Les tests « non exécutés » sont expressément distingués des contrôles réussis.


## Addendum d'exécution — documents privés et Storage (30 décembre 2026, 23 h)

- Migration `20261230230749_documents_eleves_private_tenant` appliquée au seul Lab ; le fichier est versionné dans `supabase/migrations/`.
- La table `documents_eleves` est tenant-aware par clés étrangères composites vers l'élève et la classe ; sa colonne `chemin` doit commencer par l'identifiant exact de l'établissement.
- Transaction Lab : insertion d'un document valide et répétition via l'upsert acceptées ; chemin préfixé par une autre école refusé ; relation élève/classe/établissement croisée refusée. `ROLLBACK` : zéro ligne résiduelle.
- La table possède RLS activée, zéro policy directe, aucun privilège `anon/authenticated` et les droits nécessaires de `service_role` uniquement.
- Le code serveur a été durci : le helper `cheminStorageDansEtablissement` valide les chemins de lecture/suppression ; le rangement, le nettoyage de photos, les fonctions d'inscription et les lectures de documents reçoivent maintenant l'identifiant de l'école active.
- Le bucket Lab `dossiers-eleves` reste privé, limite 10 MiB et MIME JPEG/PDF. `storage.objects` garde RLS activée sans policy directe.
- **Non testé en E2E** : upload/téléchargement/remplacement/suppression des octets réels via HTTP authentifié. Les tests SQL vérifient le schéma, les privilèges et les contraintes, pas le transport fichier de l'application.
- En production, `documents_eleves` et le bucket `dossiers-eleves` sont absents ; aucune modification n'a été faite. `demandes_inscription` est également absente du Lab et de la production, écart de schéma distinct à traiter séparément.
- Rapport détaillé : `docs/tests/RECETTE_STORAGE_DOCUMENTS_TENANT_LAB_2026-12-30.md`.

