# Recette — identité unique, espace Parent et switching

**Date :** 30 décembre 2026  
**Environnement :** Supabase `King School Security Lab` (`rwlauafxswyuxwortzeo`)  
**État production :** lecture seule ; aucune migration appliquée  
**Migrations de laboratoire :** `add_admin_and_minedu_app_roles`, `school_spaces_parent_prof_and_bulletin_domain`, `add_student_details_jsonb`  
**Identifiant de référence :** `KS-QA-20261230-0658-X8DDUK`

## Résultats

| Cas | Manipulation synthétique | Résultat |
|---|---|---|
| Enseignant + Parent dans la même école | Attribution de Parent au compte Enseignant A, puis changement de contexte Parent → Enseignant | PASS |
| Tentative de changement non autorisé | Le même compte demande l'espace Parent de l'école B sans appartenance dans B | REFUS attendu |
| Parent dans deux écoles | Attribution temporaire d'un espace Parent B à un parent A, changement Parent A → Parent B → Parent A | PASS |
| DA + DE + Parent | Attribution via le Préfet à un compte Direction, vérification des trois rôles et du maintien de l'espace professionnel actif | PASS |
| Rôle non attribué | Tentative de bascule vers Admin sans attribution préalable | REFUS attendu — espace non attribué |
| Famille avec cinq enfants | Création temporaire de quatre élèves supplémentaires et de quatre liens pour un parent ayant déjà un enfant rattaché | PASS — total observé : 5 |
| Nettoyage | `ROLLBACK` de la transaction de test, puis nouvelle lecture des données | PASS — aucun des quatre élèves ou liens temporaires ne reste |
| Contexte actif après rollback | Lecture des comptes Enseignant et Parent synthétiques | PASS — Enseignant A reste Enseignant A ; Parent A reste Parent A |

## Ce qui est démontré

- Le modèle `roles_attribues` conserve les appartenances par utilisateur, rôle et établissement.
- Le modèle permet Parent + Enseignant, Parent + DA, Parent + DE et Parent + DA + DE dans le même établissement ; les droits restent séparés par espace actif.
- Un même utilisateur peut avoir un espace Parent dans deux établissements et changer de contexte sans changer d'identifiant.
- La table `student_parents` n'impose aucun plafond du nombre d'enfants rattachés au même parent.
- Le test de cinq enfants a été exécuté dans une transaction annulée ; il n'a pas créé de données persistantes.
- À la création ou à la personnalisation d'un compte, le rôle professionnel est sélectionné comme espace initial lorsqu'il coexiste avec Parent. L'utilisateur peut ensuite basculer vers Parent depuis « Mon compte ».

## Conditions d'utilisation dans l'interface

Dans une même école, le Préfet peut créer le compte avec le rôle établissement puis cocher Parent, ou ouvrir un compte existant de l'école et ajouter Parent. Le Parent voit les enfants que l'établissement a réellement rattachés à son compte dans `student_parents`.

Le parent n'a pas à saisir « 5 enfants » ni à enregistrer lui-même des élèves. La liste et le compteur sont produits à partir des liens vérifiés de la base. L'école demeure responsable du rattachement de chaque fiche ; un matricule seul ne donne aucun droit d'accès.

Pour une personne qui a déjà un compte dans une autre école, l'appartenance à la deuxième école doit elle aussi être autorisée par cette école. Le modèle SQL accepte plusieurs espaces par école ; la recherche sécurisée d'une identité existante d'une autre école et sa demande de rattachement inter-écoles restent un parcours à compléter. Il ne faut pas contourner ce contrôle en exposant une recherche publique de profils.

## Correctifs de schéma

- `public.matieres.domaine` a été ajouté au Lab avec `NOT NULL DEFAULT 'Autres branches'`. Le code de création utilise ce domaine de repli si aucune valeur n'est choisie.
- `public.students.details` a été ajouté au Lab en `jsonb NOT NULL DEFAULT '{}'`, car les fonctions d'inscription et de dossier élève l'utilisent pour les renseignements complémentaires.

La production ne possède toujours pas ces colonnes : les migrations de production restent à préparer, à revoir et à approuver.

## Limites restantes

- Le test de switching est exécuté directement par les fonctions SQL dans le Lab ; le parcours complet depuis l'interface React/TanStack doit encore être validé en Preview.
- Vercel ne fournit pas le Preview actuel du dépôt privé d'organisation sous le plan Hobby ; la CI de GitHub valide les tests et la compilation mais ne remplace pas le test navigateur.
- Aucun rôle, aucun rattachement parent-enfant et aucune colonne de production n'ont été modifiés.

**Conclusion :** la structure SQL testée supporte une seule identité, plusieurs espaces Parent/professionnels et cinq enfants ou davantage. La recette interface et l'onboarding d'une identité déjà existante dans une école différente restent à finaliser.


## CI du code — run #50 (30/12/2026)

Le dernier lot de code incluant le libellé « Personnaliser les rôles » passe le workflow GitHub Actions #50 sur le commit `6c7909218478270789b3ff2fc91c7705cca93015` : 14 fichiers de tests, 86 tests réussis, compilation réussie et 22 assets navigateur inspectés sans marqueur server-only contrôlé. Cette preuve porte sur les tests/build/bundle ; la recette navigateur Parent et Storage reste à effectuer en Preview.

## Contrôles complémentaires de révocation et d'isolation

| Cas | Résultat observé | Verdict |
|---|---|---|
| Retrait de Parent alors que Parent est l'espace actif | Le Préfet conserve uniquement Professeur ; `user_roles` revient automatiquement à Professeur | PASS |
| Réutilisation de l'ancien espace Parent après révocation | La fonction SQL refuse : espace non attribué | REFUS attendu |
| Tentative d'un Préfet de l'école A de modifier le compte de l'école B | La fonction SQL refuse : compte n'appartenant pas à l'école | REFUS attendu |
| Lecture de `roles_attribues` par `authenticated` | Le compte lit uniquement ses propres attributions | PASS |
| Écriture directe dans `roles_attribues` par `authenticated` | INSERT, UPDATE et DELETE non accordés | PASS |
| Exécution des RPC de gestion par `authenticated` | `choisir_role_actif` et `definir_roles_compte` non exécutables par authenticated ; exécution serveur privilégiée uniquement | PASS |

Tous ces contrôles ont été exécutés dans une transaction annulée (`ROLLBACK`). Aucun changement persistant des rôles synthétiques n'a été conservé.