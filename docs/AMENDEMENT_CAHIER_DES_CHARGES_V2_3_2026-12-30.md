# KING SCHOOL — Amendement au cahier des charges V2.3

**Date :** 30 décembre 2026  
**Périmètre :** identité unique, personnalisation des rôles, Parent multi-enfants et switching multi-écoles.  
**Statut :** code et Supabase Security Lab synchronisés ; CI #54 verte ; recette UI/E2E en attente de Preview.

> **Sécurité :** tous les changements de schéma et essais décrits ici concernent exclusivement le projet `King School Security Lab` et des données synthétiques. Le projet Supabase de production n'a pas été modifié. PR #6 reste ouverte, en brouillon et non fusionnée.

## 1. Règle produit

Une personne dispose d'un seul compte KING SCHOOL, d'un seul numéro de connexion et d'un seul mot de passe. Les espaces sont attribués par rôle et par établissement. Parent peut coexister avec un rôle professionnel (Enseignant, DA, DE, DD ou autre rôle explicitement autorisé) sans fusionner ses permissions. Le cumul professionnel reste limité à DA + DE ; DA + DE + Parent est autorisé. Un seul espace est actif à la fois.

Si plusieurs espaces sont attribués, le compte démarre côté établissement lorsqu'un rôle professionnel existe. Depuis `Mon compte → Changer d'espace`, l'utilisateur peut choisir un rôle et un établissement auxquels il est autorisé.

## 2. Personnalisation et enfants

- À la création d'un compte établissement, le Préfet choisit le rôle professionnel puis peut cocher Parent dans `Personnaliser les rôles`.
- Depuis `Plus → Comptes de l'école`, le Préfet peut ajouter ou retirer Parent sur un compte existant dans son école.
- Un seul compte peut être Parent de cinq enfants ou davantage. Le parent ne déclare pas le nombre d'enfants ; l'accueil dérive la liste depuis `student_parents`.
- L'établissement rattache chaque fiche élève au compte Parent. Un matricule seul ne permet jamais de revendiquer un élève ou d'ouvrir son dossier.
- Les enfants rattachés dans plusieurs écoles correspondent à des espaces Parent distincts par établissement ; le changement d'école reste soumis à une appartenance validée par l'école concernée.

## 3. Switching et sécurité

- `roles_attribues(user_id, role, etablissement_id)` conserve les espaces autorisés ; `user_roles` ne contient que le contexte actif.
- Chaque bascule transmet rôle + établissement et le serveur revalide l'appartenance, l'état du compte et l'état de l'école.
- Le cache de l'ancien espace est vidé avant l'ouverture du nouvel espace.
- Les retraits de rôle invalident l'ancien espace ; le contexte revient à un rôle encore attribué.
- `authenticated` lit uniquement ses propres attributions dans `roles_attribues` et ne dispose d'aucun privilège INSERT/UPDATE/DELETE sur cette table. Les RPC de switching et gestion ne sont pas exécutables directement par `authenticated` ; elles sont appelées côté serveur privilégié.

## 4. Écarts de schéma alignés dans le Lab

- ENUM `public.app_role` : ajout de `admin` et `minedu_admin`.
- Table `public.roles_attribues`, index uniques, contrôle des combinaisons, politique de lecture de ses propres attributions et RPC de switching.
- `public.matieres.domaine`, requis par le calcul des bulletins.
- `public.students.details` en JSONB, requis par les fonctions de fiche et d'inscription élève.

Migrations de branche :
- `supabase/migrations/20261230061228_add_admin_and_minedu_app_roles.sql`
- `supabase/migrations/20261230061409_school_spaces_parent_prof_and_bulletin_domain.sql`
- `supabase/migrations/20261230062000_add_student_details_jsonb.sql`

## 5. Tests exécutés dans Supabase Security Lab

| Test | Résultat |
|---|---|
| Un Parent rattaché à cinq enfants | 5 liens obtenus pour une identité ; aucun plafond de cinq |
| Switching Enseignant A → Parent école B → Parent école A | PASS |
| Cumul DA + DE + Parent | PASS |
| Rôle non attribué | Refus attendu |
| Retrait de Parent alors que Parent est actif | Retour automatique au rôle professionnel |
| Réutilisation de l'espace Parent après révocation | Refus attendu |
| Préfet A modifie un compte B | Refus attendu |
| RLS `roles_attribues` | Le compte ne voit que ses propres attributions |
| Écriture directe par `authenticated` | INSERT/UPDATE/DELETE non accordés |
| RPC de switching/gestion par `authenticated` | Exécution refusée ; appel serveur privilégié uniquement |

Les jeux de données et les modifications de test ont été exécutés dans des transactions annulées par `ROLLBACK`. Après vérification, aucune fixture temporaire ne subsiste.

## 6. CI et état de livraison

- Branche : `security/fixes-nonintegrations-2026-12-29`.
- Commit de référence : `30872f685ad6cb8ff2bed8342d4c2d40fedbb9ab`.
- PR #6 : ouverte, draft, non fusionnée.
- CI #54 : 14 fichiers de tests, 86 tests réussis, compilation réussie et 22 assets navigateur inspectés sans marqueur server-only.
- Production Supabase : lecture seule pendant cette campagne ; `admin`, `minedu_admin`, `roles_attribues`, `matieres.domaine` et `students.details` n'y ont pas été ajoutés.

## 7. Réserves avant pilote

1. Créer une Preview/staging sûre reliée au Lab ; la Preview Vercel actuelle est bloquée par la configuration dépôt privé d'organisation / plan Hobby.
2. Valider en navigateur la création et la personnalisation d'un compte professionnel + Parent, l'édition/retrait de Parent et le switching réel.
3. Exécuter l'appel HTTP authentifié des bulletins Parent avec enfant lié/non lié et période publiée/non publiée.
4. Tester suppression du lien parent-enfant, désactivation du compte et suspension de l'école.
5. Tester les handlers Storage : upload, téléchargement, remplacement et suppression ; mauvais rôle, mauvais établissement, MIME et taille refusés.
6. Préparer une migration de production revue, sauvegardée, réversible et soumise à approbation explicite avant toute modification de production.

**Conclusion :** la règle métier et les contrôles SQL sont validés dans le Lab ; ils ne valent pas validation navigateur/HTTP ni autorisation de migration en production.