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
- Guide : instructions de configuration des périodes et des coefficients ajoutées.

« Autre » n’est supprimé que des rôles. La raison d’absence « Autre » de l’espace Parent reste un motif, pas un rôle.

Validation locale : syntaxe JavaScript et suite PostgreSQL simulée réussies (19 contrôles, dont RLS parents/enseignants, coefficients figés, bulletins pondérés et décisions disciplinaires). Cette simulation n’est pas un test contre le projet Supabase réel.

Le projet Supabase réel n’a pas été modifié. L’installation complète actuelle vise un projet Supabase de test vide; ne l’exécutez pas sur le projet privé existant avant d’avoir comparé son schéma et préparé une migration additive isolée.

