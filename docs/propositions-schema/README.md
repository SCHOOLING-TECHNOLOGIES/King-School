# Propositions de schéma historiques — ne pas appliquer

Les scripts `01` à `07` et leurs scripts de retour arrière sont des propositions antérieures à la Version 2.0 du cahier des charges du 28 décembre 2026. Ils ne sont pas appliqués à Supabase et ne constituent plus un plan de migration valable.

La V2 supprime les frais scolaires ordinaires et les abonnements SaaS d’établissement, puis les remplace par une contribution numérique de 5 USD par élève et par année scolaire, répartie entre SCHOOLING TECHNOLOGIES, EquityBCDC et l’école. Voir [DEMANDE_SCHEMA_CONTRIBUTION_V2.md](../DEMANDE_SCHEMA_CONTRIBUTION_V2.md) pour la demande fonctionnelle de schéma à examiner avec Lovable.

Les rôles cumulatifs doivent suivre la V2 : seul `admin` + `direction` peut être attribué au même compte; un rôle à la fois est actif. L’espace Ministère utilise `minedu_admin`. Les scripts historiques utilisent des hypothèses et parfois un identifiant Ministère `ministere` qui ne correspond pas aux types Supabase actuels.

Ne pas exécuter ces fichiers, les migrations 0004–0006 ou leurs scripts de retour arrière sur le projet connecté. Première étape requise : inventaire de l’état distant, sauvegarde, migration V2 conçue pour le schéma réellement présent, puis recette dans un projet de test.
