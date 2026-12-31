# Décision produit — identité unique et espaces Parent/professionnels

**Date :** 30 décembre 2026  
**Statut :** règle produit retenue ; migrations et interface vérifiées dans le projet Supabase Security Lab. Production non modifiée.

## 1. Une seule identité par personne

Une personne conserve un seul compte KING SCHOOL, un seul numéro de connexion et un seul mot de passe. Elle ne doit pas créer un deuxième compte simplement parce qu'elle exerce une fonction dans l'établissement et qu'elle y a également un ou plusieurs enfants.

## 2. Espaces attribués

Les droits sont attribués par établissement et par rôle. Dans une école, le Préfet peut personnaliser le compte d'une personne en lui attribuant :
- un rôle professionnel (Enseignant, Directeur administratif, Direction des études, Directeur de discipline, surveillant ou autre rôle autorisé) ;
- l'espace Parent en complément ;
- le cumul professionnel DA + DE reste autorisé et Parent peut être ajouté à ce cumul.

Parent reste un espace distinct. Les permissions du personnel ne sont jamais additionnées à celles du Parent. Un seul espace est actif à la fois.

## 3. Espace initial et switching

Lorsqu'un nouveau compte possède un rôle professionnel et Parent, il démarre par défaut dans l'espace de l'établissement. Depuis « Mon compte », la personne peut basculer vers Parent ou vers un autre établissement pour lequel elle possède une appartenance active.

Le sélecteur envoie un choix de rôle et d'établissement. Ce choix n'est jamais une autorisation : le serveur confirme à chaque changement que le rôle et l'établissement sont attribués à cette identité et que le compte et l'école sont actifs. Les données en cache de l'ancien espace sont effacées lors de la bascule.

## 4. Plusieurs enfants, un seul compte Parent

Un Parent peut être rattaché à autant d'élèves que nécessaire ; il n'existe pas de plafond de cinq enfants. Le nombre d'enfants affiché est calculé à partir de `student_parents`, pas déclaré par le parent.

L'établissement rattache chaque fiche élève au compte Parent. Le Parent voit les élèves qui lui sont effectivement liés dans l'établissement actif et uniquement les données autorisées/publiées. Il n'a pas à créer un compte par enfant ni à saisir un nombre d'enfants. Un matricule seul ne permet ni de revendiquer une fiche ni d'accéder à un dossier.

Si ses enfants fréquentent plusieurs établissements, le même compte reçoit un espace Parent par école et peut passer de l'un à l'autre depuis « Mon compte ». Chaque établissement doit autoriser et enregistrer son propre rattachement.

## 5. Sécurité et audit

- Les espaces sont conservés dans `roles_attribues(user_id, role, etablissement_id)`.
- `user_roles` garde le seul espace actif utilisé par les fonctions et politiques RLS existantes.
- Les changements de rôles par le Préfet, les changements d'espace et les rattachements Parent/enfant doivent être journalisés.
- Désactiver le compte ou suspendre l'établissement bloque l'accès aux espaces concernés.
- Aucun rattachement Parent n'est créé par simple saisie d'un matricule côté client.

## 6. État de validation au 30 décembre 2026

Dans `King School Security Lab` (projet Free isolé) :
- ajout des rôles `admin` et `minedu_admin` ;
- création de `roles_attribues`, du contrôle d'attribution et de la RPC de switching par rôle et établissement ;
- ajout des colonnes applicatives manquantes `matieres.domaine` et `students.details` ;
- test transactionnel de cinq enfants pour une seule identité Parent ;
- tests de bascule Enseignant école A → Parent école B → Parent école A ;
- test du cumul DA + DE + Parent ;
- refus d'une tentative de switching vers un rôle non attribué ;
- retrait de Parent en espace actif avec retour automatique vers Professeur ;
- refus d'une modification de compte hors établissement ;
- RLS `roles_attribues` vérifiée : lecture de sa propre ligne uniquement, aucune écriture directe par `authenticated` ;
- RPC de gestion non exécutables par `authenticated`.

Tous les jeux de données synthétiques de ces tests ont été annulés avec `ROLLBACK`. La production est restée en lecture seule. Le parcours navigateur complet attend un environnement Preview et la recette d'interface finale.