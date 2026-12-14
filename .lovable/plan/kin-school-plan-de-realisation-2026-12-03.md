# Kin School — plan de réalisation

## Ce que l'on construit

Une application de gestion scolaire pour plusieurs écoles de la RDC, 100 % en français, pensée d'abord pour le téléphone. Elle reprend l'apparence et les fonctions de la maquette Kin School V2 (7 rôles, onglets en bas, fiche élève type « carte FIFA »), mais avec de vrais comptes et des données centralisées et protégées, comme l'exige le rapport d'audit.

## Décisions retenues

| Sujet | Décision |
| --- | --- |
| Connexion | Numéro de téléphone + mot de passe. Aucune entrée sans mot de passe. |
| Création des comptes | Pas d'inscription libre. Le Préfet crée les comptes de son école ; il réinitialise aussi les mots de passe (aucun SMS ni e-mail en version 1). |
| Écoles | Plusieurs écoles séparées. Un compte « Plateforme » (vous) crée chaque école et son premier Préfet. |
| Frais scolaires | Saisie manuelle à la caisse en USD ou CDF, taux figé par paiement, reçu imprimable. Paiement en ligne via Chariow en option, plus tard. |
| Abonnement | Payé par les parents via Chariow, confirmé automatiquement par Chariow. |
| Règles métier | Les 10 règles du cahier des charges priment sur les maquettes. Exemple : un solde impayé ne verrouille jamais un bulletin (une ancienne maquette faisait l'inverse). |
| Maquettes | Kin School V2 sert de référence produit ; la maquette d'abonnement reste une référence secondaire. |
| Données de démonstration | Une école fictive avec des noms inventés, jamais de vraies personnes. |

## Rôles

| Rôle | Périmètre |
| --- | --- |
| Plateforme | Crée les écoles et leur Préfet ; ne voit pas les dossiers des élèves |
| Préfet (dir) | Accès total à son école |
| Direction | Lecture globale de son école |
| Directeur de discipline | Discipline, convocations, rapports |
| Professeur | Ses classes et matières uniquement |
| Caisse | Paiements et soldes, jamais les notes ni la discipline |
| Surveillant | Présences, incidents, justificatifs |
| Parent | Ses enfants uniquement |

## Phases

Une phase à la fois ; je m'arrête après chacune pour votre validation.

### Phase 1 — Fondations (à réaliser dès approbation)

- Activation de Lovable Cloud pour stocker les données et gérer les comptes.
- Écoles, comptes, rôles et journal d'audit, avec droits d'accès contrôlés côté serveur.
- Écran de connexion par téléphone et mot de passe, déconnexion, changement de mot de passe.
- Espace Plateforme : créer une école et son Préfet.
- Espace Préfet : créer, désactiver un compte et réinitialiser un mot de passe.
- Habillage complet : couleurs #153F94 / #F6B90C, polices Bricolage Grotesque et Figtree, thème clair/sombre mémorisé, en-tête, onglets du bas propres à chaque rôle (onglets encore vides).
- Éléments de base : carte, étiquette, bouton, champ, panneau glissant du bas, message de confirmation.
- École fictive de démonstration avec un compte par rôle.
- Vérifications : un compte ne voit que les onglets de son rôle ; un compte d'une école ne lit rien d'une autre école ; un visiteur non connecté ne lit rien.
- Aucun module métier à ce stade.

### Phase 2 — Élèves et classes
Fiches élèves (matricule KS-26-XXXX, photo, parents rattachés), classes par niveau RDC, matières, coefficients, professeurs, changement de classe historisé, archivage. Tests : parent limité à ses enfants, professeur à ses classes.

### Phase 3 — Notes et évaluations
Évaluations et barèmes, saisie rapide, moyenne pondérée, statut provisoire, rang seulement si la classe est complète, journal des modifications, bulletin côté parent. Une note manquante n'est jamais un zéro.

### Phase 4 — Présences, discipline, justificatifs
Appel P/R/J/A, statistiques, alerte à 3 absences non justifiées, incidents signalés puis validés, sanctions, justificatifs soumis par le parent et validés.

### Phase 5 — Finances à la caisse
Paiements manuels USD/CDF avec taux figé, refus d'un paiement supérieur au solde, référence unique contre les doublons, reçus numérotés imprimables, soldes par classe, historique parent. Tests : la caisse ne lit jamais les notes.

### Phase 6 — Tableau de bord, convocations, administration
Statistiques cliquables, élèves à surveiller, convocations (Nouvelle, Consultée, Clôturée), horaires, paramètres, taux du jour, journal d'audit, export/import JSON avec contrôle strict du fichier.

### Phase 7 — Abonnement via Chariow
Paiement de l'abonnement par le parent, confirmation automatique signée par Chariow, état de l'abonnement visible par le parent et la Plateforme. Option : paiement en ligne de tranches de frais scolaires à montant fixe.

### Phase 8 — Finitions
Installation sur téléphone, états vides, animations légères, tests à 390 / 768 / 1024 px, accessibilité (clavier, contrastes, fermeture par Échap), guide d'utilisation et de mise en service.

## Risques et points à trancher plus tard

- Chariow en RDC : je n'ai pas pu confirmer que M-Pesa, Orange Money ou Airtel Money y sont acceptés. À vérifier dans votre compte Chariow avant la phase 7.
- Chariow demande une adresse e-mail à l'acheteur, alors que vos parents se connectent par téléphone. À résoudre en phase 7.
- Commission Chariow de 10 à 15 % par vente : acceptable pour un petit abonnement, coûteuse pour des frais scolaires.
- Prix de l'abonnement et effet d'un abonnement expiré : à me préciser avant la phase 7 (la maquette indiquait 3 $ par enfant et par an).
- Mot de passe oublié : sans SMS ni e-mail, seul le Préfet peut le réinitialiser.
- Travail hors ligne avec synchronisation (demandé par l'audit) : hors version 1 ; l'application demandera une connexion Internet.
- Envoi de SMS, WhatsApp ou e-mails aux familles : hors version 1, notifications dans l'application seulement.
- Double authentification pour Direction et Caisse (recommandée par l'audit) : non prévue en version 1.

## Détails techniques

- Socle : le projet actuel (TanStack Start, React, TypeScript, Tailwind v4, shadcn/ui, TanStack Query). Il remplace le couple Vite + React Router du cahier des charges, sans effet visible.
- Backend : Lovable Cloud (PostgreSQL, comptes, stockage des photos).
- Connexion par téléphone : première étape de la phase 1 = vérifier que la connexion native téléphone + mot de passe fonctionne sans envoi de SMS pour des comptes créés par un administrateur ; sinon, identifiant interne dérivé du numéro normalisé (+243…), invisible pour l'utilisateur.
- Création de comptes : fonction serveur réservée aux rôles Plateforme et Préfet, vérifiée côté serveur ; aucune clé privée dans le navigateur.
- Tables de la phase 1 : `etablissements`, `profiles` (lié au compte, sans rôle), `user_roles` (compte, école, rôle ; table séparée pour éviter toute élévation de privilège), `journal` (auteur, action, avant, après, date).
- Type `app_role` : plateforme, dir, direction, disc, prof, caisse, surv, parent.
- Fonctions de contrôle `SECURITY DEFINER` : rôle du compte, école du compte ; ajoutées par phase : parent de l'élève, professeur de la classe/matière.
- Chaque table porte `etablissement_id` ; RLS activée partout, politiques distinctes SELECT / INSERT / UPDATE / DELETE avec `WITH CHECK`, droits `GRANT` explicites, rien pour les visiteurs anonymes.
- Les tables métier (students, classes, matieres, evaluations, notes, eval_log, sessions_appel, marks, payments, incidents, discipline, convocations, justificatifs, timetable, notifications, abonnements) sont créées dans leur phase, avec contraintes (montants positifs, note dans le barème, référence de paiement unique) et tests d'accès positifs et négatifs.
- Calculs sensibles (moyenne, rang, solde) faits et testés côté serveur ; tests automatiques pour chaque règle métier.
- Chariow (phase 7) : clé API et secret de signature stockés comme secrets ; point d'entrée public qui vérifie la signature `x-chariow-signature` et ignore les doublons via `x-pulse-delivery-id` ; cycle créé, en attente, confirmé, refusé.
- Règles métier consignées dans `AGENTS.md` pour être relues à chaque phase.
