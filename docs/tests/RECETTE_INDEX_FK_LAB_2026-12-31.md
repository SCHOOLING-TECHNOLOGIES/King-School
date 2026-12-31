# Recette des index de clés étrangères — Security Lab

Date : 31 décembre 2026  
Projet : King School Security Lab (`rwlauafxswyuxwortzeo`) — Free  
Migration Lab : `20261231095418_add_fk_indexes_after_inventory`

## Diagnostic initial

Le Supabase Advisor Lab signalait 48 clés étrangères sans index couvrant leurs colonnes. Une comparaison avec les index réellement disponibles a montré :
- 43 contraintes sans index équivalent sur les colonnes de tête ;
- 5 autres cas déjà couverts par un index composite qui utilise les deux colonnes de la FK, mais dans l'ordre inverse. Ces index restent utiles pour une recherche avec égalité sur les deux colonnes ; nous n'ajoutons pas de doublon uniquement pour satisfaire le linter.

## Action exécutée

43 index B-tree ont été créés dans le Lab, regroupés par table et colonnes FK. Ils couvrent notamment les colonnes auteur/validation, les références élèves/classes/établissements, les clés de quotas, les notes, présences, sanctions et changements d'élèves.

Vérification SQL après migration : **43 index `ixfk_*` présents**.

## Résultat Advisor après migration

- `unindexed_foreign_keys` : **48 → 5**.
- Les cinq alertes restantes sont les composites déjà couverts dans l'ordre inverse :
  1. `discipline_decisions(student_id, etablissement_id)`
  2. `evaluations(classe_id, etablissement_id)`
  3. `incidents(student_id, etablissement_id)`
  4. `sanctions(student_id, etablissement_id)`
  5. `students(classe_id, etablissement_id)`

Nous conservons ces index existants car ils commencent par `etablissement_id`, utile aux requêtes établissement, et couvrent aussi la paire lorsque les deux valeurs sont filtrées ensemble. Ajouter cinq doublons inversés augmenterait le coût d'écriture et de stockage sans bénéfice démontré.

- `unused_index` : **60** signaux informationnels après création. Le Lab n'a pratiquement pas de trafic ; ces index ne peuvent pas encore démontrer leur utilisation. Ne pas les supprimer automatiquement. Réévaluer après des requêtes représentatives et des données de charge réalistes.
- Les alertes Auth et RLS/no-policy connues restent inchangées. Aucun accès RLS n'a été élargi.

## Portée Production

Un fichier séparé est proposé dans PR #8 : `supabase/migrations/20261231095418_add_fk_indexes_after_inventory.sql`. Il comprend uniquement les **40** index correspondant aux tables déjà présentes en Production ; les trois index des tables Lab-only `demandes_inscription` et `roles_attribues` sont exclus.

La migration Production est versionnée mais **non appliquée**. Elle attend la revue PR, la validation Preview Supabase et le Go/No-Go explicite.


## Actualisation Advisor ultérieure — 31/12/2026

La dernière lecture Advisor du Security Lab affiche **58 index inutilisés** (contre 60 au contrôle précédent), toujours informationnels et sans charge représentative. Les cinq clés étrangères non indexées restent exactement les composites en ordre inversé documentés plus haut ; aucune duplication additionnelle n'a été créée.
