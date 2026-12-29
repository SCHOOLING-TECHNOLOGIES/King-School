# Plan d'exécution — abonnement SaaS KING SCHOOL
Date de référence : 29 décembre 2026

## 1. Décision produit confirmée

L'abonnement SaaS d'établissement est réintégré au périmètre. La formule dépend de l'effectif inscrit/actif de l'établissement :

| Formule | Effectif | Trimestre | Année |
|---|---:|---:|---:|
| Essentielle | 1 à 600 élèves | 30 USD | 100 USD |
| Pro | 601 à 1 200 élèves | 60 USD | 220 USD |
| Premium | 1 201 élèves et plus | 120 USD | 460 USD |

Les bornes doivent être testées sans chevauchement : 600 = Essentielle; 601 = Pro; 1 200 = Pro; 1 201 = Premium.

## 2. Argument commercial / économie annuelle

Message court :
**« Payez l'année à l'avance et économisez 20 USD par rapport à quatre paiements trimestriels. »**

| Formule | 4 trimestres | Annuel | Économie | Réduction |
|---|---:|---:|---:|---:|
| Essentielle | 120 USD | 100 USD | 20 USD | 16,7 % |
| Pro | 240 USD | 220 USD | 20 USD | 8,3 % |
| Premium | 480 USD | 460 USD | 20 USD | 4,2 % |

L'économie de 20 USD est une comparaison annuel prépayé contre quatre trimestres, pas contre le mensuel.

Positionnement commercial :
- Essentielle : « L'essentiel pour structurer la gestion de votre établissement jusqu'à 600 élèves. »
- Pro : « Plus de capacité pour accompagner la croissance de votre école, de 601 à 1 200 élèves. »
- Premium : « Une formule adaptée aux établissements de grande taille, à partir de 1 201 élèves. »

Option semestrielle évoquée : 60 USD/semestre ou 100 USD/an. Deux échéances semestrielles de 60 USD totalisent 120 USD; la formule annuelle à 100 USD économise donc 20 USD. Son rattachement aux tranches d'effectif doit être confirmé avant activation générale.

Le mensuel n'est pas validé. Les anciens documents investisseurs affichent 25/50/100 USD/mois; la discussion récente a évoqué 60/70 USD sans préciser suffisamment l'affectation aux niveaux. Ne pas afficher, coder ou facturer un prix mensuel avant arbitrage du Product Owner.

Les modules, limites d'utilisateurs, stockage, usage IA, quotas et avantages différenciants par formule ne sont pas définis. Ne rien inventer.

## 3. Payeur et contrôle du paiement

- Le payeur est l'établissement, pas les parents.
- Le Préfet et le Directeur Administratif (DA) peuvent déclarer/effectuer le paiement; le DA ne doit pas être empêché si le Préfet est indisponible.
- Distinguer déclaration du paiement, vérification de preuve et activation définitive.
- L'acteur qui confirme/active reste à valider avant tout paiement réel.
- Sandbox/simulation uniquement jusqu'à validation bancaire.
- Aucun frais scolaire ordinaire, minerval ou flux de caisse n'est réintroduit.
- Ne pas bloquer les bulletins ou l'accès aux données scolaires sur impayé sans nouvelle décision formelle.

## 4. Lots à mettre en standby

La contribution EquityBCDC de 5 USD/élève/an est distincte de l'abonnement SaaS établissement et reste **EN ATTENTE**. Ne pas lancer le webhook, le raccordement bancaire ni les écritures de contribution. La répartition déjà discutée 3/1/1 n'est pas modifiée.

L'équipe de développement n'est pas mise en standby : ses tâches de sécurisation et le lot SaaS restent actifs. Le standby concerne la contribution EquityBCDC uniquement.

## 5. Répartition du travail et calendrier Trello

Carte principale : https://trello.com/c/Xn75i3xo/tarifs-saas-par-effectif-integrer-la-decision-product-owner-et-clarifier-les-periodicites
Carte de planification : https://trello.com/c/xIFW9WOT/planning-accelere-pilote-au-7-janvier-date-butoir-10-janvier
Carte de requalification quota-gate : https://trello.com/c/XhC6Y6fW/p1-requalifier-le-quota-gate-pour-le-nouvel-abonnement-saas
Carte contribution EquityBCDC en attente : https://trello.com/c/G4fMdY56/contribution-numerique-equitybcdc-5-usd-eleve-an-standby

Répartition convenue :
- **Emmanuel Gbagba** — avant le 3 janvier : inventaire des tables ks3_subscriptions, RPC, fonctions, guards et quota-gate; proposition de modèle par effectif; revue des besoins de schéma. Aucune migration distante manuelle.
- **Junior Ntonto** — avant le 5 janvier : résolution de formule par effectif; période et validations côté serveur; permissions Préfet/DA; refus Parent; tests backend.
- **Donat Tamouk** — avant le 5–6 janvier : interface d'abonnement par tranche, choix trimestre/année, message et économie annuelle, prix mensuels non confirmés masqués.
- **Jordy Lubini** — avant le 6–7 janvier : tests des seuils 600/601/1 200/1 201, économies, périodicités, permissions, refus Parent, absence de données fictives et CI/build.
- **Emmanuel + Junior** — avant le 6 janvier : requalifier le quota-gate; identifier les dépendances; décider d'une adaptation ou d'un remplacement. Ne pas supprimer le moteur historique sans preuve.
- **Donat** — avant le 6 janvier : support commercial court valorisant la gestion adaptée à la taille de l'école et l'économie annuelle de 20 USD.
- **Shadai** — arbitrer l'affectation de l'offre semestrielle aux tranches, le mensuel, les différences de services, la fin du pilote gratuit de dix écoles et l'autorité d'activation.

Pause d'équipe : 31 décembre 2026 au 2 janvier 2027. Reprise le 3 janvier. Jalons de recette pilote le 7 janvier; stabilisation au plus tard le 10 janvier.

## 6. Conditions de sécurité et de livraison

- Ne jamais insérer de données ou comptes fictifs dans Supabase production.
- Ne pas activer d'intégration bancaire réelle, webhook ou transaction.
- Les migrations passent par le workflow Lovable officiel; aucune édition manuelle des migrations/Drizzle si AGENTS.md l'interdit.
- Aucune fusion dans main ni déploiement sans validation.
- Aucun état « terminé » sans tests, build, preuve et revue.
- Conserver les P0/P1 de sécurité : RLS notes_log, contexte des rôles, bucket privé, trigger discipline, absence de service_role dans le bundle, multi-écoles.

## 7. État réel au moment de la reprise

- Les nouvelles décisions et le plan sont documentés sur la branche GitHub backup/abonnements-2026-12-29.
- Trello place le chantier SaaS dans « En cours »; la contribution EquityBCDC reste « En attente ».
- Les quatre développeurs apparaissent dans la liste des membres du tableau; leur confirmation d'accès et l'affectation native des cartes restent à contrôler.
- Le workspace Lovable a signalé qu'il est à court de crédits. Le code de l'application connectée n'a donc pas encore reçu ces modifications.
- La V12 locale présente les règles par effectif et le parcours de déclaration de démonstration; elle n'est pas déployée et n'est pas reliée à Supabase.
- Supabase contient des notebooks de référence en lecture seule; aucun schéma ni aucune donnée métier n'a été modifié pour ce chantier.
