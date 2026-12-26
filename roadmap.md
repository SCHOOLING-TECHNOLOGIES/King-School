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

### Phase 1 — Fondations : code présent, base en ligne à mettre à jour

- Authentification par téléphone et mot de passe.
- Écoles, comptes, rôles, journal d'audit et règles d'accès.
- Espace Plateforme et espace Préfet.
- Habillage KIN SCHOOL, navigation par rôle et composants de base.
- Essai local sur `localhost`.
- [x] Rôles métier cumulables, avec un seul rôle actif à la fois. Schéma à appliquer : `docs/propositions-schema/`.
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

### Phases 3 à 6 — code métier local présent, vérification Supabase requise

3. Notes et évaluations : saisie manuelle, notes absentes distinctes de zéro, validation du Préfet, publication séparée et consultation parent limitée aux bulletins publiés; tests de code présents. E2E réel avec comptes Supabase à faire.
4. Présences, discipline et justificatifs : fonctions et écrans raccordés; seules les sanctions issues d'incidents validés peuvent compter; présence configurable, journal et alertes parent. Tests de code présents, mais E2E des accès RLS et des notifications sur Supabase à faire.
5. Finances : écrans et fonctions serveur ajoutés localement, avec tarif hérité de la classe, ajustement individuel audité, paiement manuel USD/CDF plafonné atomiquement au solde, taux historique par paiement, reçus imprimables et permissions Préfet/Caisse/Direction/Parent séparées. Correction locale : le Préfet peut saisir le premier taux lorsque celui-ci est encore NULL. **Vérifié localement** : 20 tests, TypeScript et build réussis. **Pas encore active sur Supabase** : `0004_finances.sql` doit être rapprochée du schéma distant puis appliquée; le navigateur Supabase et le CLI n'étaient pas accessibles dans cette session.
6. Tableau de bord, convocations, horaires et administration : tableau de bord, convocations et horaires ajoutés localement; migrations `0005_convocations.sql` et `0006_horaires.sql` non appliquées.
7. Abonnements SaaS : offres V5.1, plafonds et simulation présents; traitement des notifications de paiement écrit et testé localement. Paiement réel en attente de la documentation et des clés FlexPay.
8. Espace Ministère, Kin Assistant sans IA externe, envoi automatique des saisies hors ligne : code présent.
9. Finitions : application installable, affichage adapté et exports présents; accessibilité et déploiement à terminer.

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

Priorités avant mise en service : application ordonnée de `0004` à `0006` puis de `docs/propositions-schema/`, prévention des doublons atomique, stockage privé des photos/documents, puis tests E2E sur Supabase avec plusieurs comptes et écoles. Les migrations locales `0004` à `0006` restent à rapprocher du schéma distant. Le clone contient des changements non publiés et est en retard sur `origin/main`; aucun push n'a été effectué dans ce travail. Vercel reste exclu.
