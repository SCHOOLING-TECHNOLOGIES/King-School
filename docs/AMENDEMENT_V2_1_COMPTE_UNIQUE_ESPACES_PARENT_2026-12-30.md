# Amendement V2.1 — identité unique, Parent multi-enfants et switching

**Date :** 30 décembre 2026  
**Projet :** KING SCHOOL — SCHOOLING TECHNOLOGIES  
**Portée :** amendement fonctionnel et technique au cahier des charges V2.0.

## 1. Décision produit

Une personne possède **un seul compte King School**, un seul numéro de connexion et un seul mot de passe, même lorsqu'elle remplit plusieurs fonctions dans la même école.

Le compte peut avoir plusieurs espaces attribués :
- Enseignant ;
- Directeur administratif (DA) ;
- Directeur des études (DE) ;
- Directeur de discipline ;
- Préfet ;
- Parent.

L'espace Parent est indépendant des espaces professionnels, mais il peut être rattaché à la même identité. Un seul espace est actif à la fois. La personne bascule depuis **Mon compte → Changer d'espace**, sans se déconnecter.

Exemples :
- Enseignant + Parent ;
- DA + Parent ;
- DE + Parent ;
- DA + DE + Parent ;
- un Parent rattaché à plusieurs écoles, avec un espace Parent propre à chaque école.

Le cumul professionnel reste limité à DA + DE. Les rôles Plateforme et Ministère restent des espaces système distincts.

## 2. Parcours de personnalisation

### Nouveau compte
Le Préfet crée d'abord le compte établissement avec le rôle professionnel de départ. Dans la même fiche de création, il peut également cocher **Parent** lorsque la personne a un ou plusieurs enfants scolarisés dans l'école.

### Compte existant
Dans **Plus → Comptes de l'école**, le Préfet ouvre la fiche d'une personne déjà connue, coche ou décoche Parent, puis enregistre les rôles. Le compte Auth et le numéro de téléphone ne sont pas dupliqués.

### Connexion et switching
La personne se connecte une seule fois. Dans **Mon compte**, les espaces disponibles sont affichés avec le rôle et, si nécessaire, le nom de l'école. Exemple : « Parent · Complexe scolaire A » et « Enseignant · Complexe scolaire A ».

Le changement d'espace :
1. est envoyé au serveur avec le rôle et l'établissement ciblés ;
2. est vérifié contre les appartenances attribuées et l'état actif de l'école ;
3. met à jour le contexte actif conservé côté base ;
4. vide le cache de données de l'ancien espace avant d'ouvrir le nouvel espace ;
5. est inscrit au journal.

Le navigateur ne choisit jamais seul ses permissions. Une URL, un matricule ou un paramètre modifié ne donne aucun accès.

## 3. Parent et enfants

Le parent **ne renseigne pas un nombre d'enfants pour créer des lignes fictives**. Les enfants visibles sont ceux qui sont réellement rattachés à son compte dans `student_parents` par l'école.

Un même Parent peut être relié à autant d'élèves que nécessaire. Il n'existe pas de plafond de cinq enfants. Le formulaire d'inscription conserve seulement une limite sur le nombre de comptes Parent associés à une fiche élève ; cette limite n'est pas une limite du nombre d'enfants par famille.

À la connexion dans l'espace Parent :
- l'accueil affiche la liste de tous les enfants liés dans l'école active ;
- chaque entrée donne les éléments d'identification scolaire utiles (nom, matricule et classe) ;
- les résultats exposent uniquement les bulletins publiés des enfants liés ;
- les présences, justificatifs et autres données restent filtrés par relation parent-enfant et établissement.

Pour plusieurs écoles, la même identité conserve un espace Parent par établissement. Le parent change d'école dans Mon compte ; il n'a pas à recréer un compte.

### Rattachement et prévention des erreurs
Le matricule seul n'est pas un jeton d'accès et ne permet pas de revendiquer automatiquement un enfant. Le rattachement est effectué ou confirmé par l'établissement à partir de sa fiche élève et d'un compte Parent existant. Une future procédure d'auto-rattachement devra inclure une vérification par l'école ou un secret de validation à usage contrôlé, un journal et des tests anti-usurpation.

## 4. Modèle de données

- `profiles` : identité unique et téléphone de connexion.
- `roles_attribues` : une ligne par combinaison utilisateur + rôle + établissement. Elle décrit tous les espaces autorisés.
- `user_roles` : un seul rôle et établissement actifs à la fois, utilisés par les contrôles RLS existants.
- `student_parents` : relation d'un parent à un élève dans un établissement.

L'espace Parent est donc une appartenance par établissement, pas un deuxième compte Auth. Une identité peut avoir Parent dans plusieurs écoles et un rôle professionnel dans une ou plusieurs écoles.

Les policies et fonctions serveur continuent de contrôler le contexte actif. La séparation des espaces n'accorde pas au Parent les permissions de l'Enseignant, du DA ou du DE ; elle permet seulement de choisir lequel de ses contextes attribués est actif.

## 5. Correction du décalage des matières

Le code de bulletin utilise `matieres.domaine`, mais la colonne était absente du schéma Lab et Production. Le Lab a reçu le champ `domaine` avec la valeur par défaut `Autres branches`. Le code d'insertion applique le même repli quand l'option de domaine n'est pas renseignée.

Cette correction a été testée dans le Lab uniquement. La production n'a pas été modifiée.

## 6. Validation effectuée sur le Supabase Security Lab

Les essais ont été réalisés dans des transactions annulées :
- un compte synthétique Enseignant A reçoit un espace Parent A et bascule Parent → Enseignant sans changer d'identifiant ;
- la tentative de bascule vers un espace Parent de l'école B non attribué est refusée ;
- un compte Parent A reçoit un second espace Parent B et peut basculer entre les deux écoles ;
- cinq liens enfant-parent sont créés temporairement pour le même parent ; le total renvoyé est cinq, sans limite de famille ;
- les essais ont été annulés, aucune donnée de test temporaire n'a été conservée.

Le test est un test de base/droits sur le Lab. L'interface complète et les appels TanStack Start nécessitent encore une Preview reliée au Lab.

## 7. Garde-fous et travaux restant à faire

1. Synchroniser la migration 12a (ENUM) puis 12b (espaces Parent) sur toute base cible après backup et revue ; aucune application en production sans approbation explicite.
2. Tester l'écran de personnalisation et le switching avec des comptes authentifiés en Preview.
3. Tester les bulletins, présences et justificatifs des enfants rattachés, dont un enfant non lié et un enfant de l'autre établissement.
4. Tester le retrait du rôle Parent et d'un lien parent-enfant, la suspension d'école et la révocation immédiate.
5. Ajouter plus tard une procédure sûre d'auto-demande de rattachement par matricule + validation de l'école ; ne pas activer de revendication automatique sur matricule seul.
6. Conserver les résultats de test dans GitHub et refaire la CI après chaque mise à jour.

**Statut de production : inchangé.** La migration, les tables, les policies, les données et les paramètres Auth du projet Supabase de production restent intacts.


## 8. Vérification du code et de la CI — 30 décembre 2026

Après la mise à jour de l'interface de personnalisation (« Personnaliser les rôles »), le workflow GitHub Actions **#50** a réussi sur le commit de code `6c7909218478270789b3ff2fc91c7705cca93015` : 14 fichiers de tests, 86 tests réussis, build réussi et 22 assets navigateur inspectés sans marqueur server-only contrôlé.

Cette validation confirme les tests automatisés et le build du code. Elle ne remplace pas la recette navigateur/HTTP des fonctions Parent et Storage. La PR #6 reste ouverte en brouillon et non fusionnée ; le projet Supabase de production reste inchangé.
