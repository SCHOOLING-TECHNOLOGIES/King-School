# Plan d'exécution — équipe KING SCHOOL, pilote SaaS
Date : 29 décembre 2026
Branche : `product/saas-pilot-2026-12-29`
Objectif : préparer une version pilote testable, pas un déploiement de production.

## Règles communes
- Lire le cahier V2 et les décisions du 29/12 avant intervention.
- Toutes les modifications de code sur branches de tâche et PR ; pas de push direct sur main.
- Pas de frais scolaires ordinaires, pas de contribution numérique, pas d'abonnement Parent.
- OPT Gateway pour abonnement école uniquement, frais ajoutés au payeur ; Sandbox/test uniquement.
- OmniRoute pour l'IA, appels serveur uniquement.
- Pas de données réelles d'élèves dans fixtures, prompts ou tests.
- Pas de migration Supabase ni de déploiement live avant Preview, backup, revue RLS et Go explicite.
- Ne pas bloquer notes/bulletins pour impayé.

## Emmanuel Gbagba — référent base, sécurité et architecture
1. Inventorier les tables `ks3_*`, contraintes, migrations et fonctions dépendantes du modèle FlexMobile/Parent.
2. Préparer une migration réversible pour les périodicités 3/6/12 mois et le provider OPT Gateway.
3. Requalifier le quota-gate existant et les RPC de quota : plus de plan Parent, limites IA internes seulement.
4. Revoir RLS, idempotence des paiements, frontière service_role et journalisation.
5. Vérifier le cloisonnement RAG multi-écoles et définir la séparation du module comptable sur mesure.
Livrable : schéma cible, migration candidate, analyse de risques et preuve Preview ; aucune écriture Production.

## Junior Ntonto — backend et logique métier
1. Implémenter/tester la résolution plan + périodicité + prix à partir de l'effectif serveur.
2. Appliquer le principe de non-changement en milieu de période et la tolérance de croissance de 10 % au renouvellement, paramétrable.
3. Préparer l'adaptateur OPT Gateway serveur : devis, checkout, webhook documenté, idempotence et statuts.
4. Faire respecter les rôles payeurs établissement (Préfet/DA selon permissions) ; refuser Parent.
5. Préparer endpoints OmniRoute côté serveur et métrologie par établissement.
Livrable : fonctions serveur et tests unitaires/intégration sur environnement isolé.

## Donat Tamouk — interface et parcours utilisateur
1. Finaliser responsive mobile des écrans essentiels.
2. Concevoir trois cartes tarifaires avec trimestre, semestre et année seulement, prix net, frais OPT ajoutés au payeur affichés distinctement au checkout, et économies de 20 USD/an vs 4 trimestres.
3. Ajouter les états de paiement pending/success/failed/cancelled et messages accessibles, sans considérer le retour navigateur comme preuve.
4. Finaliser les flux import/export Excel/CSV : prévisualisation, correspondance colonnes, détection doublons, erreurs et rapport final.
5. Vérifier le bulletin PDF haute qualité et l'aperçu impression.
6. Préparer UX du portail parent inclus ; ne pas afficher de facture d'abonnement Parent ni de collecte de frais scolaires.
Livrable : UI/UX responsive reliée à des données de test isolées.

## Jordy Lubini — QA, CI et POC IA
1. POC OmniRoute : vérifier les IDs des trois modèles et mesurer qualité, latence, coûts, disponibilité et fallback.
2. Tester cas pédagogiques Mistral, tâches rapides Gemini et tâches complexes/backup DeepSeek.
3. Tests des seuils 600/601/1 200/1 201, tolérance 10 %, renouvellement et périodes 3/6/12 mois.
4. Tests OPT Gateway sandbox : signature invalide, montant/devise différents, replay, doublon et états échoués.
5. Tests multi-écoles/RAG/roles avec jeux fictifs et tests de non-régression.
6. CI test/build et rapport des défauts.
Livrable : matrice de tests, résultats reproductibles et rapport POC.

## Shadai Lesenge — Product Owner et sécurité
1. Confirmer avec les promoteurs pilotes les offres, la valeur des rapports et la tolérance d'effectif.
2. Négocier au cas par cas la participation parent éventuelle plafonnée à 5 USD et documenter unité/période/consentement ; aucune mise en paiement automatisée avant accord.
3. Valider les périmètres Pro/Premium et le contrat des modules comptabilité/secrétariat sur mesure.
4. Obtenir documentation et accès sandbox officiels OPT Gateway ; valider les frais ajoutés au payeur.
5. Signer les critères de recette et le Go/No-Go de chaque lot sensible.
Livrable : arbitrages écrits, validation commerciale pilote et approbation sécurité.

## Jalons de travail proposés
- 30–31 décembre : audit base, source de vérité, contrats externes et inventaire.
- 3 janvier : schéma cible, résolution tarifs et premières fonctions server-side.
- 4 janvier : interface, sandbox paiement et POC IA.
- 5 janvier : tests croisés, import/export, permissions, rapports.
- 6 janvier : correction des défauts et paquet pilote/recette.
- La production reste hors périmètre tant que la recette et le Go explicite ne sont pas signés.

## Définition de « prêt pour pilote »
- Tests unitaires et build réussis.
- RLS et permissions testés sur deux établissements synthétiques.
- Aucun secret dans le bundle client.
- Paiement OPT exclusivement en test ; aucun débit réel.
- OmniRoute côté serveur et garde-fous IA testés.
- Import/export et impression bulletin validés sur fichiers synthétiques.
- Support/onboarding initial du pilote documenté.
- Risques connus, procédure de retour arrière et compte rendu de recette.
