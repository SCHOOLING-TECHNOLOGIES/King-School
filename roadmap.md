# Feuille de route — KIN SCHOOL

## Architecture convenue

- **Application et base :** application web + Supabase. Vercel est hors du travail actuel.
- **Base de données PostgreSQL, authentification et stockage de fichiers :** Supabase.
- **Code source, sauvegarde et historique des modifications :** GitHub.
- **Développement local :** déjà commencé et essayé sur `localhost`.
- Dépôt GitHub : `SCHOOLING-TECHNOLOGIES/Kin-School`, branche distante `main`.
- Le clone local est en retard sur `origin/main` et comporte des changements locaux non publiés; le fusionner et le pousser nécessite un rapprochement dédié.
- Le schéma Supabase doit être vérifié sur le projet connecté avant d'appliquer une migration.
- **Interface :** français, pensée d'abord pour le téléphone, pour les écoles de la RDC.

## Phases du projet

### Phase 1 — Fondations : base présente, cumul des rôles à terminer

- Authentification par téléphone et mot de passe.
- Écoles, comptes, rôles, journal d'audit et règles d'accès.
- Espace Plateforme et espace Préfet.
- Habillage KIN SCHOOL, navigation par rôle et composants de base.
- Essai local sur `localhost`.
- [ ] Un compte établissement doit pouvoir porter plusieurs rôles métier. Le schéma courant impose `user_roles.user_id UNIQUE`; il faut une migration coordonnée qui adapte aussi `has_role()`, `current_etablissement_id()`, le contexte serveur, les politiques RLS, la gestion de comptes et les routes.
- [ ] Valider les refus d'accès par rôle et l'isolation entre deux écoles sur Supabase avec des comptes dédiés.

### Phase 2 — Élèves et classes : code présent

- [x] Écrans classes et élèves.
- [x] Rattachement des comptes parents existants.
- [x] Matières, coefficients et attribution des professeurs.
- [x] Matricules, archivage et historique des changements de classe.
- [x] Alerte de doublon côté serveur sur identité complète et date de naissance, et alerte immédiate dans la démo.
- [ ] Ajouter une contrainte transactionnelle côté base pour empêcher les doublons créés simultanément; le contrôle serveur actuel n'est pas atomique.
- [ ] Photos d'élèves reportées. Aucun envoi, affichage ou lien de photo n'est activé dans le prototype courant.
- [ ] Créer le bucket privé Supabase et ses politiques; téléverser les photos/PDF, créer des URL signées et décider si un OCR est requis. La démo accepte un fichier en mémoire, sans stockage ni OCR.
- [ ] Vérification avec une base Supabase de développement et des comptes de test par rôle.
- Migration `0001_eleves_classes.sql` présente. Le mémo affirme qu'elle a été exécutée dans Supabase; le suivi Drizzle reste à rapprocher avant d'utiliser `db:migrate`.

### Phases 3 et 4 — code métier local présent, vérification Supabase requise

3. Notes et évaluations : saisie manuelle, notes absentes distinctes de zéro, validation du Préfet, publication séparée et consultation parent limitée aux bulletins publiés; tests de code présents. E2E réel avec comptes Supabase à faire.
4. Présences, discipline et justificatifs : fonctions et écrans raccordés; seules les sanctions issues d'incidents validés peuvent compter; présence configurable, journal et alertes parent. Tests de code présents, mais E2E des accès RLS et des notifications sur Supabase à faire.

### Phase 5 — quotas SaaS, mode gratuit et mode hors ligne

- Définir les quotas du mode gratuit et les règles de consommation avant de les appliquer aux créations.
- Finaliser le fonctionnement hors ligne autorisé et la synchronisation idempotente.
- Aucune limite ne doit être appliquée tant que ses définitions et son comportement pour les offres payantes ne sont pas configurés.

### Phase 6 — tableau de bord, convocations, horaires et administration

- Tableau de bord, convocations et horaires présents localement.
- Les parents doivent accéder uniquement aux convocations de leurs enfants et aux horaires de leurs classes.
- Vérifier les migrations de ces modules sur une base Supabase isolée avant mise en service.

### Phase 7 — offres et abonnements SaaS

- Tarifs V5.1 du dossier stratégique à configurer pour les offres établissement et parent.
- Le paiement reste simulé; aucun webhook ni abonnement simulé ne confirme un paiement réel ou n'active un abonnement.

### Hors périmètre produit

- Les frais scolaires, soldes et reçus liés au minerval ne font pas partie du produit validé. Le code local existant ne doit pas être présenté comme une fonctionnalité prête à l'emploi; les statistiques de frais sont exclues du tableau de bord.

8. Finitions : PWA, accessibilité, responsive, documentation et déploiement.

## Règles métier déjà convenues

- Une note manquante n'est jamais un zéro; le rang n'est calculé que lorsque les notes requises sont complètes.
- Un impayé ne bloque jamais l'accès aux notes ou aux bulletins.
- Un incident ne compte qu'après validation par un rôle autorisé.
- Chaque paiement CDF conserve le taux appliqué à la date du paiement.
- Les frais sont saisis manuellement; aucun débit automatique.
- Les changements sensibles sont inscrits au journal d'audit.
- Un parent ne voit que ses enfants; un professeur uniquement ses classes et matières; la caisse n'accède ni aux notes ni aux données disciplinaires.
- Chaque action confirme son résultat visiblement.

## Prochaine étape

Priorités avant mise en service : migration coordonnée pour les rôles cumulés, prévention des doublons atomique, stockage privé des photos/documents, puis tests E2E sur Supabase avec plusieurs comptes et écoles. Les migrations locales `0004` à `0006` restent à rapprocher du schéma distant. Le clone contient des changements non publiés et est en retard sur `origin/main`; aucun push n'a été effectué dans ce travail. Vercel reste exclu.
