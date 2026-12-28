# Demande Lovable historique — rôles, inscriptions et verrouillage

> **Cette demande a été remplacée par le Cahier des charges V2.0 du 28 décembre 2026.** Ne pas appliquer telle quelle : sa règle d’accès Parent (absence seule), son cumul de rôles et son modèle de contribution ne sont plus la référence. Les rôles autorisés et le modèle bancaire sont décrits dans `BUSINESS_RULES.md` et `docs/DEMANDE_SCHEMA_CONTRIBUTION_V2.md`. Les contrôles techniques d’inscription, doublons atomiques et verrous restent des pistes à réexaminer après inspection du schéma Supabase réel.

À appliquer au schéma Supabase du projet Kin School, après inspection de la base actuellement connectée. Ne pas remplacer ni réinitialiser les données existantes.

## Rôles d'un compte d'établissement

- Remplacer l'unicité globale de `user_roles.user_id` par une unicité `(user_id, etablissement_id, role)`.
- Ajouter le rôle `admin` (libellé « Directeur administratif ») à `app_role`. Il s'agit d'un rôle d'établissement, jamais d'un rôle parent ou plateforme.
- Conserver Parent et Plateforme dans leurs espaces distincts. Refuser un compte combinant un rôle parent/plateforme et un rôle d'établissement.
- Faire retourner à `obtenirContexte` et `chargerActeur` toutes les affectations du compte. Le rôle actif doit être choisi explicitement parmi ses affectations vérifiées; ne jamais choisir arbitrairement une ligne.
- Adapter `has_role`, `current_etablissement_id`, RLS, création/désactivation/réinitialisation des comptes, navigation et contrôles serveur. Toute affectation doit appartenir à l'établissement actif.
- Droits inscription : Préfet (`dir`), Direction des Études (`direction`) et Directeur administratif (`admin`) peuvent lire, créer et modifier le dossier élève et demander son archivage réversible. Aucun de ces droits ne donne accès aux notes par lui-même. Chaque changement écrit avant/après dans `journal`.
- Le Directeur administratif n'obtient aucun accès aux données de notes/discipline ni aux actions de caisse par le seul fait de son rôle. La règle « caisse ne lit ni notes ni discipline » reste absolue, même si un compte possède plusieurs rôles : l'autorisation se vérifie par action, et aucun rôle ne doit élargir un endpoint sans justification explicite.

## Prévention atomique des doublons

- Faire le contrôle de l'identité normalisée (noms/prénoms/postnom + date de naissance) dans la même transaction que la création, avec verrou transactionnel sur l'école et l'empreinte d'identité.
- Retourner un conflit métier explicite avec le matricule du dossier existant. Ne pas fusionner ni archiver automatiquement.
- Garder la date de naissance non renseignée distincte d'une date artificielle; les homonymes doivent pouvoir être confirmés manuellement.

## Verrou d'édition des dossiers

- Créer une table de verrous par établissement et ressource élève, avec `owner_user_id`, jeton aléatoire, dates d'expiration et heartbeat. Ne jamais exposer les téléphones.
- Ajouter des RPC atomiques acquérir/renouveler/libérer. Un verrou actif appartient à une seule session; un autre éditeur reçoit le nom affichable du titulaire et l'heure d'expiration, sans pouvoir modifier ou archiver.
- Les fonctions serveur de modification, changement de classe et archivage doivent vérifier le jeton du verrou dans la transaction qui écrit et journalise. Le verrou d'une nouvelle inscription porte sur l'empreinte normalisée jusqu'à création de l'identifiant élève.
- Libérer sur sauvegarde/annulation/navigation, renouveler périodiquement et expirer automatiquement les sessions abandonnées. Ne pas permettre de forcer la libération d'un verrou actif; prévoir une reprise après expiration.
- Publier les événements de verrou via Supabase Realtime (ou polling borné si Realtime n'est pas activé). Le client affiche « Dossier en cours de modification par [nom] » et désactive ses actions.

## Critères de recette

1. Un compte avec les trois rôles de l'école voit le sélecteur de rôle; l'accès de chaque écran et endpoint correspond au rôle actif.
2. Deux comptes de la même école peuvent voir les élèves, mais une seule session modifie/ archive un dossier à la fois; l'autre voit le nom du titulaire.
3. Un verrou expiré est récupérable; un ancien jeton ne peut plus écrire.
4. Deux créations simultanées de la même identité ne produisent qu'un élève; la seconde reçoit le conflit métier.
5. Deux écoles ne peuvent ni lire les verrous ni les élèves de l'autre.
6. Les journaux enregistrent auteur, action, état avant/après; les refus d'accès sont testés par rôle.

## Phase 5 — finances

La fonction `definir_taux_usd_cdf` doit autoriser la première configuration lorsque `etablissements.taux_usd_cdf` vaut encore `NULL` : vérifier l'existence de l'école via `FOUND`, et non via la nullité de l'ancien taux. Le formulaire du Préfet doit être visible avant cette première configuration.

Rapprocher les migrations financières locales avec le schéma distant avant exécution. Recetter les tarifs hérités de classe, ajustements individuels, paiements manuels USD/CDF, taux conservé par paiement, reçus, journal, plafonnement atomique au solde, et séparation des permissions Préfet/Direction/Caisse/Parent. Aucun débit automatique ni blocage des bulletins pour impayé.

## Accès Parent — changement demandé

- L'espace Parent ne conserve que l'accueil sans chiffres et le signalement d'absence. Pas de résultats/bulletins, présence consultable, frais, horaires, convocations ou abonnement. Pas de messagerie entrante ni d'assistant.
- Les fonctions serveur de l'application refusent ces lectures parent; les justificatifs d'absence restent accessibles au parent concerné, mais la réponse textuelle de l'école n'est pas renvoyée.
- À appliquer en base via Lovable : retirer Parent de `peut_voir_evaluation`, `peut_voir_horaires`, `peut_voir_convocation`, `peut_voir_frais`, des politiques RLS lecture des périodes, sessions/présences/incidents/sanctions/convocations; conserver uniquement son propre justificatif d'absence. Vérifier aussi l'accès REST direct avec un jeton Parent.

## Mode gratuit et hors ligne

- Les statistiques agrégées du tableau de bord école/Parent ne sont pas chargées en mode gratuit.
- Les actions gratuites demandées sont des brouillons locaux, démarrés à la première action, supprimés à 72 heures. Ils ne sont jamais envoyés à Supabase.
- Tout rôle abonné peut travailler hors ligne pendant une heure au maximum; ses actions en attente expirent après une heure sans synchronisation. Le rôle gratuit n'a aucun mode hors ligne.
- Avant de livrer, connecter le stockage temporaire aux parcours d'inscription, de notes et d'appel, faire appliquer les refus de persistance gratuits côté serveur, puis tester expiration, retour en ligne, collisions et effacement sur appareil.
