# Changements du pilote — 13 décembre 2026

Cette copie part du ZIP `Kin-School-V5-pilote-2-2026-12-13.zip` transmis par l’utilisateur.

- Sécurité RLS: rôle parent explicite, refus par défaut sans rattachement, enseignants limités aux classes et matières attribuées, messages enseignants limités à leurs classes.
- Appel: pointage et clôture via fonctions SQL limitées par école, classe et date; seules les classes affectées à l’enseignant sont clôturables.
- Paiements: validation de montants positifs finis, reçu retourné sans exposer le nom de l’élève; paiement direct interdit côté client.
- Audit: enregistre les valeurs précédentes et nouvelles lors des modifications; fonctions avec recherche de schéma vide et privilèges explicites.
- Hors ligne: actions conservées uniquement en mémoire de la page/session, pas en localStorage. Rafraîchir/fermer avant synchronisation perd les actions en attente.
- Bulletins : années et périodes scolaires, coefficients par classe et matière, coefficient figé avec chaque note et moyenne pondérée calculée sur les notes publiées.
- Discipline : réglages par école du capital, du seuil d’alerte, des intervalles de mentions et des mesures disponibles; les signalements ne sanctionnent pas automatiquement et seul le Directeur de Discipline prend la décision.
- Discipline / sécurité : journalisation des signalements et sanctions, plafonnement des retraits au capital annuel, notification parent forcée pour les mesures qui l’exigent, accès parent limité aux décisions publiées de son enfant.
- Intégration Supabase réelle : migrations additives sur le schéma français existant (`etablissements`, `students`, `periodes_scolaires`, `incidents`); configuration semée pour l’école actuelle sans créer d’élèves ni de sanctions.
- Alertes discipline : seuil configurable sur les points retirés et sur le nombre de signalements validés; le rôle `disc` peut lire les périodes et prendre la décision, publication parent via mise à jour RLS d’une seule colonne.
- Écran connecté `application/discipline-live.html` : rôle `dir` configure capital, alertes, mentions et mesures; rôle `disc` saisit et publie les décisions; parents voient uniquement leurs décisions visibles.
- Guide : instructions de configuration des périodes et des coefficients ajoutées.

« Autre » n’est supprimé que des rôles. La raison d’absence « Autre » de l’espace Parent reste un motif, pas un rôle.

Validation locale : syntaxe JavaScript et 32 contrôles PostgreSQL simulés réussis (19 du pilote autonome et 13 du module live). Les migrations live sont appliquées au projet Supabase Kin School; RLS est activé sur les quatre tables de discipline. Le linter signale zéro problème critique et conserve sept avertissements préexistants sur des fonctions `SECURITY DEFINER` utilisées par les politiques existantes.

Les parcours login/rôle n’ont pas encore été essayés sur Supabase : aucun compte n’est rattaché dans `user_roles`. L’installation autonome `installation.sql` avec préfixe `ks3_` reste destinée à un projet de test; utilisez les migrations ciblées pour la base Kin School réelle.

