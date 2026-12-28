# Demande de schéma — comptes Ministère

## Objectif

Ajouter des comptes institutionnels `minedu_admin` pour le portail MINEDU-NC. Ces comptes vivent dans un espace distinct des comptes d'établissement, Parent et Plateforme.

## Compte et administration

- Ajouter `minedu_admin` à l'enum `app_role`.
- Un compte Ministère ne porte aucune affectation d'établissement (`etablissement_id IS NULL`). Il ne peut pas cumuler ce rôle avec Parent, Plateforme ou un rôle d'établissement.
- La Plateforme est le seul rôle autorisé à créer, désactiver, réinitialiser et consulter la liste des comptes Ministère. Chaque action sensible écrit un événement dans `journal` sans y enregistrer de secret.
- L'authentification reste celle de Kin School par numéro de téléphone. Ne jamais exposer l'identifiant interne dérivé du téléphone.
- `obtenirContexte`, `chargerActeur`, `has_role`, les politiques RLS et la gestion des comptes doivent reconnaître ce rôle sans l'associer à une école.

## Accès aux données

- `minedu_admin` ne lit aucune table nominative d'élèves, parents, comptes, notes, présence, discipline ou paiement.
- Ne pas accorder de requête libre sur les tables métier ni sur les lignes d'établissement.
- Exposer uniquement des vues ou fonctions d'agrégats explicitement autorisées, avec les niveaux géographiques et indicateurs validés par MINEDU-NC.
- Définir et appliquer un seuil anti-réidentification avant de publier des groupes. Le seuil, les indicateurs et les dimensions géographiques restent à valider avec l'interlocuteur institutionnel; ne pas les inventer.
- Refuser les agrégats sous le seuil et vérifier les accès REST directs par jeton Ministère.
- Établir la provenance, la date de mise à jour, l'exhaustivité et les règles de dédoublonnage des indicateurs.

## Portée de la première livraison

1. Ajouter le rôle et le cycle de vie des comptes Ministère via la Plateforme.
2. Préparer un espace de connexion distinct, sans afficher de statistiques fictives.
3. Laisser le portail de statistiques désactivé jusqu'à la livraison et à la validation des vues agrégées, du seuil anti-réidentification et des tests d'accès.
4. Activer l'interface de gestion seulement après déploiement du schéma avec `VITE_KS_MINISTRY_ACCOUNTS=true`.

## Contraintes d'application

Le dépôt Kin School indique que Lovable gère le schéma Supabase. Appliquer le changement d'enum, les contraintes et les politiques via le flux Lovable, après inspection du schéma distant. Ne pas ajouter de migration Drizzle ou Supabase à la main et ne pas réinitialiser la base.

## Recette

1. La Plateforme crée et désactive un compte `minedu_admin`; un Préfet ne peut pas le faire.
2. Un compte Ministère se connecte avec son téléphone et n'a aucune école active.
3. La connexion mixte `minedu_admin` + Parent/Plateforme/établissement est refusée.
4. Les tables nominatives et financières répondent par refus ou zéro ligne, aussi en REST direct.
5. Seules les vues agrégées approuvées sont accessibles; les groupes sous le seuil sont masqués.
6. Les créations, désactivations et réinitialisations sont journalisées.
