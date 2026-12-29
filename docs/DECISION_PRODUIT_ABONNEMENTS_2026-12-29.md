# Décision produit — abonnements KING SCHOOL

Date de mise à jour : 29 décembre 2026. Cette décision du Product Owner remplace les règles tarifaires antérieures incompatibles.

## Tarification par effectif

| Offre | Effectif | Trimestre | Année |
|---|---:|---:|---:|
| Essentielle | 1 à 600 élèves | 30 USD | 100 USD |
| Pro | 601 à 1 200 élèves | 60 USD | 220 USD |
| Premium | 1 201 élèves et plus | 120 USD | 460 USD |

L'offre est déterminée par le nombre d'élèves inscrits/actifs dans l'établissement. Les bornes sont non chevauchantes.

## Périodicités à clarifier

Une modalité semestrielle a été évoquée à 60 USD par semestre ou 100 USD par année pour des établissements fonctionnant par semestre. Son rattachement exact aux niveaux Essentielle/Pro/Premium doit être précisé; ne pas la traiter comme une quatrième formule et ne pas généraliser le montant à toutes les tailles sans confirmation.

Le tarif mensuel reste non confirmé. Les anciens documents mentionnent 25/50/100 USD par mois, mais ces montants sont historiques. Les montants de 60/70 USD évoqués oralement n'ont pas été attribués de manière certaine aux trois niveaux. Aucun prix mensuel ne doit être activé ni affiché comme validé avant clarification.

Les quotas, modules, stockage, volume IA et conditions de dépassement par niveau restent à définir. Ne pas inventer les écarts fonctionnels.

## Payeur et autorisations

Le payeur est l'établissement. Le Préfet et le Directeur Administratif (DA) peuvent déclarer/faire le paiement; le DA ne doit pas être bloqué si le Préfet est indisponible. La gestion des tarifs, le contrôle de la preuve de paiement et l'activation technique sont des permissions distinctes. L'acteur autorisé à confirmer l'activation devra être explicitement défini avant le paiement réel.

Le parent ne paie pas l'abonnement de l'école. Aucune donnée fictive (compte, élève, identifiant, mot de passe, abonnement ou transaction) ne doit être insérée dans Supabase de production.

## Simulation / production

Les paiements restent en simulation ou Sandbox tant que la convention bancaire, la documentation API et la validation serveur ne sont pas achevées. Aucune capture d'écran ni déclaration de paiement ne confirme un paiement réel.

Cette décision remplace l'ancienne règle « aucun abonnement SaaS d'établissement » uniquement sur l'existence d'offres, les seuils, les montants confirmés et les acteurs payeurs. Elle ne réintroduit pas les frais scolaires ordinaires, le minerval, la caisse scolaire ou un paiement individuel des parents. La contribution EquityBCDC de 5 USD/élève/an demeure distincte et en attente selon la décision qui lui est propre.