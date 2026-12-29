# Journal des décisions produit — décisions orales consignées au 29 décembre 2026

Ce document centralise les informations données oralement par le Product Owner pendant les échanges du 29 décembre 2026 afin qu'elles ne dépendent plus de la mémoire de conversation. Il distingue explicitement les décisions tarifaires confirmées, les règles à traiter comme provisoires et les points qui restent à valider.

## 1. Abonnements de l'établissement — grille communiquée

| Offre / périodicité | Trimestre | Semestre | Année |
|---|---:|---:|---:|
| Essentielle | 30 USD | — | 100 USD |
| Pro | 60 USD | — | 220 USD |
| Premium | 120 USD | — | 460 USD |
| Offre à périodicité semestrielle (nom/niveau à définir) | — | 60 USD | 100 USD |

Les trois offres Essentielle, Pro et Premium utilisent les périodicités trimestrielle et annuelle. Une offre alternative pour les établissements fonctionnant au semestre doit accepter 60 USD par semestre ou 100 USD par an. Son nom, son niveau/équivalence, ses plafonds et ses services ne sont pas encore définis : ne rien inventer. Ne pas assimiler cette offre semestrielle à la formule Pro sans validation.

Le parent ne paie pas l'abonnement de l'établissement. Le payeur est l'établissement, avec la possibilité pour le Préfet et le Directeur Administratif (DA) de déclarer/effectuer le paiement. Le DA ne doit pas être bloqué sous prétexte que le Préfet n'est pas disponible. La gestion du prix, la validation bancaire et l'activation technique doivent rester des permissions distinctes; l'autorité qui confirme définitivement le paiement doit encore être explicitement validée.

Cette décision remplace l'ancienne règle « aucun abonnement SaaS d'établissement » uniquement sur l'existence des offres, leurs montants, périodicités et les acteurs autorisés à payer. Elle ne réintroduit ni frais scolaires ordinaires, ni minerval, ni caisse scolaire, ni paiement parent par parent.

Aucune donnée de compte, élève, paiement ou abonnement fictive ne doit être insérée dans Supabase. La démo V12 utilise des données fictives locales uniquement. La grille tarifaire est une décision produit; aucune intégration de paiement réelle, aucun débit, aucun webhook ni activation de production ne sont autorisés sur la seule base de cette décision tarifaire.

Le pilote gratuit de dix établissements mentionné dans la V2 reste un point à concilier avec les nouvelles offres : déterminer si la grille s'applique après le pilote ou à des écoles hors pilote. Ne pas choisir arbitrairement.

## 2. Rôles prévus dans l'espace établissement

La liste de rôles exprimée dans l'échange est :
- Préfet / Recteur
- Directeur Administratif (DA)
- Directeur des Études (DE)
- Directeur de Discipline (DD)
- Enseignant
- Surveillant
- Personnaliser

La fonction « Personnaliser » a été décrite comme permettant de combiner 2 ou 3 rôles au maximum par établissement, Parent compris, avec refus d'un quatrième rôle. La réponse antérieure mentionnait un ZIP de tests `king_school_option_b_v3.zip`; cet artefact n'a pas été retrouvé dans les fichiers accessibles lors de la consolidation. La limite de 4e rôle doit donc être revalidée à partir du test source avant de la déclarer prouvée.

Le principe d'un seul rôle actif à la fois par session Supabase Auth reste la règle d'architecture retenue. Les droits ne doivent pas être additionnés implicitement entre rôles. Le contexte doit être validé côté serveur et ne doit pas être choisi par une valeur de client non fiable.

La règle « le Préfet ne peut être créé que par la Plateforme » a été soulevée dans l'échange, mais la réponse orale n'a pas explicitement confirmé ou infirmé ce point. Elle reste à valider et ne doit pas être présentée comme une décision confirmée.

## 3. Journal d'activité et Préfet

Le Product Owner a précisé que le journal/historique des actions doit rester consultable par le Préfet pour son établissement. Les événements doivent être conservés dans l'historique; aucune notification automatique au Préfet pour chaque événement de journal n'est requise. Le journal est un historique consultable, pas un système d'alerte. L'accès doit rester limité au bon établissement et protégé contre la modification/suppression non autorisée.

L'audit Trello du 29/12 signalait que la base a une table `public.journal` avec RLS, mais que l'existence de l'écran complet de consultation n'était pas démontrée. L'interface de consultation du journal reste donc à vérifier/terminer.

## 4. Directeur Administratif (DA) — droits à valider

Décision minimale confirmée : le DA doit pouvoir souscrire/déclarer/payer l'abonnement de l'établissement, au même titre que le Préfet, sans être bloqué si le Préfet n'agit pas.

Les échanges décrivent le DA comme un responsable administratif qui agit largement autour des dossiers des élèves et des inscriptions, « touche à plusieurs domaines mais pas à tout ». Une proposition de matrice a été présentée, mais elle n'a pas encore été entièrement validée par le Product Owner. Base de proposition :
- créer et mettre à jour les dossiers administratifs des élèves;
- préparer les imports et corriger les informations administratives;
- créer/associer le parent vérifié à l'élève;
- consulter les classes et horaires nécessaires aux inscriptions;
- consulter les présences dans un périmètre autorisé;
- préparer une proposition d'archivage, le Préfet restant responsable de la validation;
- envoyer les communications administratives autorisées;
- déclarer/payer l'abonnement de l'établissement.

Restrictions proposées à valider : pas de saisie/modification/validation des notes, pas de publication des bulletins, pas de validation des sanctions disciplinaires, pas d'administration des comptes privilégiés du personnel, pas de lecture/édition du journal complet, pas de gestion des prix ou activation d'un paiement. Les accès exacts aux présences, classes, horaires, dossiers complets, paramètres de l'école et aux comptes Parent restent à arbitrer.

Le DA ne doit pas recevoir automatiquement toutes les permissions du Préfet; les droits doivent être définis par action et testés côté serveur.

## 5. Données et comptes de démonstration

Les comptes et données évoqués pour démonstration sont fictifs. Ils ne doivent jamais être créés dans la base Supabase de production. Les onze comptes de démo mentionnés n'ont pas été livrés comme pièce source exploitable dans la bibliothèque ou la présente conversation; aucun identifiant ni mot de passe ne doit être inventé. Ils peuvent être ajoutés ultérieurement comme données locales de démonstration ou comme fixtures de tests isolées.

## 6. État de réalisation au 29 décembre 2026

- Les décisions tarifaires ont été consignées dans le dépôt GitHub sur la branche `backup/abonnements-2026-12-29`.
- Un inventaire structurel Supabase en lecture seule existe dans le notebook `KING SCHOOL — inventaire sauvegarde structurelle — 2026-12-29`.
- La nouvelle V12 de démonstration a été mise à jour localement et archivée dans le dossier de passation, mais n'a pas été intégrée au code applicatif connecté.
- Le workspace Lovable a refusé la transmission du message d'implémentation pour cause de crédits épuisés. L'application connectée n'a donc pas reçu les changements de tarifs et de permissions.
- Aucun compte ou élève fictif n'a été écrit dans Supabase; aucune migration, aucun paiement et aucun déploiement de production n'ont été effectués.

## 7. Règle de gestion des contradictions

Ordre de référence :
1. Décisions du Product Owner consignées dans ce journal, avec date et statut;
2. Cahier des charges V2 du 28/12/2026 et `BUSINESS_RULES.md`, sauf les clauses explicitement remplacées par ce journal;
3. Cahiers de charges historiques et démos V10/V11, qui ne sont pas des sources d'autorité pour les règles de sécurité ou de facturation.

Toute nouvelle décision orale doit être ajoutée ici ou dans un nouveau journal daté, puis répercutée dans `BUSINESS_RULES.md`, les tâches Trello et les critères de tests.