# Feuille de route — KING SCHOOL

Référence de travail : décisions produit SaaS du 29 décembre 2026 et cahier développeur V2.0, modifié uniquement sur les points explicitement amendés. Dépôt : `SCHOOLING-TECHNOLOGIES/King-School`, branche de référence de cette mise à jour : `product/saas-pilot-2026-12-29`. `main` n'est pas modifiée par cette branche.

## Architecture
- React / TypeScript / TanStack Start, Supabase PostgreSQL/Auth/Storage/Edge Functions, GitHub.
- OPT Gateway pour les paiements d'abonnement SaaS ; OmniRoute pour l'IA.
- Toute logique métier et tout secret restent côté serveur. RLS par établissement et permissions revérifiées dans les fonctions serveur.
- Vercel peut héberger le frontend si la stratégie de déploiement est confirmée ; il ne doit pas héberger les secrets ou la logique backend sensible.
- Les nouvelles évolutions ne doivent pas dépendre de Lovable editor, Lovable database management ou Lovable AI Gateway.

## Phases 0 à 4 — cœur scolaire
- **Phase 0 — Reprise et fondations :** source de vérité Git, environnement Bun, CI, revue dépendances et build.
- **Phase 1 — Accès et comptes :** authentification téléphone, espaces, rôles, permissions et RLS multi-écoles.
- **Phase 2 — Élèves, classes et inscriptions :** dossiers, classes, liens parents, demandes d'inscription, détection des doublons et documents privés.
- **Phase 3 — Notes et bulletins :** note absente = NULL, validation/publication, rapports et PDF haute qualité imprimable ; lecture parent limitée aux enfants liés.
- **Phase 4 — Présences, conduite et justificatifs :** appel, clôture, justificatifs, discipline et accès parent aux informations publiées.
Ces phases ne sont prêtes pour le pilote que lorsque leurs critères de recette et tests multi-écoles sont prouvés.

## Phase 5 — modèle SaaS d'établissement et paiements
- Activer un abonnement payé par l'établissement, avec le portail Parent inclus et aucune souscription parent.
- Tarifs : Essentielle 30/55/100 USD ; Pro 60/115/220 USD ; Premium 120/235/460 USD pour trimestre/semestre/année.
- Les périodes autorisées sont 3, 6 et 12 mois ; pas de mensuel au lancement.
- OPT Gateway côté serveur, frais prestataire ajoutés au payeur, montant de base net garanti à SCHOOLING TECHNOLOGIES, webhook signé et idempotent.
- Requalifier les anciennes tables ks3_* et le quota-gate qui sont encore associés à FlexMobile, à un seul trimestre et à des quotas Parent. Préparer une migration additive et réversible.
- Aucun débit réel ni déploiement paiement live sans compte marchand, documentation API, secrets test/live séparés, recette et validation.
- Un impayé ne bloque pas automatiquement les notes, bulletins ou données scolaires existantes.

## Phase 6 — standardisation produit et segmentation
- Socle commun : élèves/inscriptions/classes, notes, bulletins PDF HD, présence, discipline, emploi du temps, Parent, messagerie, statistiques de base, import/export CSV/XLSX.
- Essentielle : rapports standards et gestion quotidienne.
- Pro : rapports avancés, indicateurs opérationnels, alertes et permissions granulaires.
- Premium : pilotage promoteur/multi-écoles consolidé, indicateurs stratégiques, permissions personnalisées et support prioritaire.
- Effectif de référence : 1–600, 601–1 200, 1 201+. Tolérance de croissance de 10 % au renouvellement pour clients existants, sans changement de prix au milieu de la période ; règle à mesurer pendant le pilote.
- Comptabilité générale et secrétariat avancé sur mesure seulement, avec contrat, cloisonnement et droits dédiés.
- Import CSV/XLSX avec mapping, prévisualisation, validation, détection doublons et rapport d'erreurs ; impression bulletins testée sur matériel courant.

## Phase 7 — OmniRoute et IA métier
- Appels IA exclusivement serveur, agent logique par établissement.
- POC Mistral Large 4 pour l'assistant pédagogique ; Gemini 3.1 Flash-Lite pour tâches rapides/structurées ; DeepSeek V4 Pro pour analyses complexes et fallback.
- IDs modèles vérifiés dans le catalogue OmniRoute.
- RAG filtré par école, rôle, utilisateur et relation Parent-enfant.
- Usage généreux sans quota visible au lancement, mais limites internes anti-abus et budgets mesurés.
- Aucun agent ne valide ou ne publie seul une note, un bulletin, une sanction ou une opération financière.

## Phase 8 — hors ligne, responsive et distribution pilote
- Finaliser responsive téléphone/tablette/desktop.
- Limiter le mode hors ligne à des opérations critiques dont la file d'attente, l'idempotence, la résolution de conflits et la reprise sont testées.
- Onboarding initial, première importation raisonnable et première formation gratuits pendant le pilote ; coût de support suivi.
- Pilote avec établissements de profils différents ; mesurer bulletins, saisie sans ressaisie, activation parent, support, coûts IA et engagement de renouvellement.

## Hors périmètre
- Aucun minerval, caisse, reçu de frais scolaires ordinaires ni comptabilité générale dans le produit standard.
- Aucune contribution numérique par élève ; ancienne piste EquityBCDC abandonnée.
- Une éventuelle participation parentale ≤5 USD peut être définie par chaque école avec son promoteur, mais assiette/période/consentement restent à valider. Aucun paiement parent automatisé ni encaissement par KING SCHOOL.
- La comptabilité et le secrétariat sont des prestations personnalisées, non incluses par défaut.

## État Supabase à la date d'inventaire
Le projet est actif. Le schéma distant contient encore des tables historiques SaaS/FlexMobile. Les périodes sont contraintes à 3 mois et les providers à mock/FlexMobile ; le quota-gate actif prend en charge Parent et école. Ces éléments nécessitent une migration préparée, testée sur Preview et réversible. Aucun changement de schéma de production n'est déclaré réalisé par la présente branche documentaire.

## Gouvernance
Chaque lot doit posséder un responsable, des critères d'acceptation, des tests, une revue sécurité et un compte rendu. Tout changement de schéma/RLS/paiement/IA contenant des données de mineurs nécessite une revue de Shadai. Aucun lancement production sans Go/No-Go explicite.
