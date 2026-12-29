# État Trello — King School — 29 décembre 2026

Tableau consulté : [King School — Pilotage, Technique, IA & Gestion](https://trello.com/b/3JEJUooM/king-school-pilotage-technique-ia-gestion)

## État réel des cartes
- 29 cartes au total.
- 6 cartes dans Terminé.
- 22 cartes dans En cours.
- 1 carte dans En attente.

Le ratio de progression produit conservé par la carte « Veille automatique — seuils de progression et validations sécurité » est de 6/16 = 37,5 % sur le périmètre de référence des 16 tâches produit. Ce ratio ne doit pas être présenté comme le pourcentage global du tableau ni du code. Les cartes de sécurité, de coordination, d'état et de pilotage sont hors dénominateur.

## Six tâches marquées terminées
1. Fusionner le travail Emmanuel / phases 0–4.
2. Publier la sauvegarde d’état pour le développeur.
3. Optimiser l’évaluation de auth.uid() dans les politiques RLS.
4. Confirmer dans V2 le périmètre des fonctions IA.
5. Comparer le cahier des charges V2 aux phases 0–4.
6. Cadrer les comptes ministériels et leurs périmètres.

Attention : « Terminé » signifie que la carte Trello est clôturée; cela ne prouve pas à lui seul qu'une fonction est déployée en production. Les preuves techniques doivent être vérifiées à part.

## 22 tâches encore dans « En cours »
### Sécurité / P0-P2
- Réconcilier le schéma des rôles avec les espaces V2 (P0).
- Prouver que la clé service_role reste absente du bundle navigateur (P0).
- Recette sécurité multi-écoles et permissions par rôle (P0).
- Corriger la RLS de notes_log (périmètre inter-écoles) (P0).
- Réparer le trigger discipline_guard_decision après déplacement des helpers (P1).
- Provisionner et sécuriser le bucket privé dossiers-eleves (P1).
- Examiner puis retirer le quota-gate SaaS encore actif (P1; à réévaluer avec la nouvelle décision d'abonnement).
- Durcir les privilèges SQL et traiter les avertissements Supabase (P2).
- Revoir les 10 avertissements de politiques RLS permissives.

### Livraison et recette cœur
- Réconcilier les migrations Supabase locales et distantes.
- Recetter notes, bulletins et lecture Parent (phase 3).
- Déplacer les fonctions métier TanStack vers Supabase.
- Rétablir la validation Supabase Preview dans GitHub Actions.
- Vérifier et corriger la route d’accueil Vercel.
- Vérifier inscriptions, transactions et stockage privé (phase 2).
- Recetter présences et conduite Parent (phase 4).
- Recetter les rôles et RLS sur deux écoles.

### Pilotage / coordination
- Veille automatique des seuils de progression et validations sécurité.
- État réel du projet et avancement — référence 29/12/2026 (à actualiser car ce document embarque des métriques plus anciennes).
- Pilotage produit, sécurité et recette finale — Shadai.
- Planning accéléré — pilote au 7 janvier (date butoir 10 janvier).
- Inviter les 4 développeurs au tableau et affecter les tâches.

## Une tâche en attente
- « Paiements — rester en attente ». Cette carte vise la contribution EquityBCDC de 5 USD/an/élève et doit rester distincte de la nouvelle grille d'abonnement SaaS de l'établissement. La nouvelle décision tarifaire ne met pas fin au standby de la contribution bancaire.

## Constats de sécurité encore bloquants
- `public.user_roles` a `UNIQUE(user_id)`; le type enum distant n'incluait pas `admin` ni `minedu_admin`; `roles_attribues` était absent dans l'inventaire distant.
- Le contexte multi-espace/session et le schéma réel ne sont pas considérés comme livrés.
- La policy `notes_log_lire` avait une branche Préfet/Direction sans filtre explicite d'établissement.
- Le trigger disciplinaire référence des helpers `public.*` déplacés vers `private.*`.
- Le bucket Storage privé `dossiers-eleves` était absent.
- La fonction Edge `quota-gate` restait active; ses dépendances doivent être recensées avant toute suppression/modification.
- Les tests d'isolation multi-écoles et de permissions Parent restent à exécuter.

## GitHub / CI / Supabase
- Branche `main` observée : `b7f73977f4eb13e976ea86aa7fc0ac61df3e3d2b`.
- Dernier workflow GitHub observé : run 52421754835, succès, sur le commit de sauvegarde 3cec0e483b7e384379c25d95001cd6d36f473439. Le run main 52382058713 sur b7f73977 est aussi vert.
- Branche de sauvegarde produit : `backup/abonnements-2026-12-29`, commit final observé `4188835cec17123da910343c7b9d7f5153395c18`.
- Supabase projet `movysiygwvockkgxamof`, état `ACTIVE_HEALTHY`, mais la branche `main` Supabase était signalée `MIGRATIONS_FAILED`. Un notebook d'inventaire structurel en lecture seule a été enregistré; il n'est pas un dump restaurable de la base.
- Le workspace Lovable est actuellement sans crédits; les changements de code app ne sont donc pas appliqués.

## Prochaine séquence recommandée
1. Arbitrer et figer la matrice de permissions DA, la visibilité du journal et la règle de création des comptes Préfet.
2. Concilier `BUSINESS_RULES.md` et le V2 avec la nouvelle décision sur les abonnements d'école.
3. Réévaluer la carte quota-gate : séparer les anciens quotas de la grille tarifaire désormais décidée; ne pas supprimer le endpoint avant l'inventaire de ses dépendances.
4. Reprendre les neuf contrôles P0/P1/P2 de sécurité et la migration des rôles via Lovable après rétablissement de crédits, sans écriture improvisée sur la production.
5. Recetter les parcours Phase 2, 3 et 4 avec deux écoles fictives isolées.
6. Obtenir les onze comptes de démonstration dans un artefact local/fixture sûr; ne pas les écrire dans Supabase de production.