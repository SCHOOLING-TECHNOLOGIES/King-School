# Journal des décisions produit — décisions orales consignées au 29 décembre 2026

Ce document centralise les informations données oralement par le Product Owner pendant les échanges du 29 décembre 2026 afin qu'elles ne dépendent plus de la mémoire de conversation. Il distingue explicitement les décisions tarifaires confirmées, les règles à traiter comme provisoires et les points qui restent à valider.

## 1. Abonnements de l'établissement — grille communiquée

La formule est déterminée par le nombre d'élèves inscrits dans l'établissement :

| Offre | Effectif de référence | Trimestre | Année |
|---|---:|---:|---:|
| Essentielle | Jusqu'à 600 élèves inclus | 30 USD | 100 USD |
| Pro | De 601 à 1 200 élèves inclus | 60 USD | 220 USD |
| Premium | À partir de 1 201 élèves | 120 USD | 460 USD |

Les bornes sont sans chevauchement : 600 relève d'Essentielle, 601 à 1 200 relève de Pro et 1 201 et plus relève de Premium.

Une modalité semestrielle a également été évoquée à 60 USD par semestre ou 100 USD par année, pour des établissements utilisant un calendrier semestriel. Son application exacte aux trois niveaux d'effectif et son éventuelle coexistence avec la tarification trimestrielle ne sont pas documentées de façon suffisamment précise : conserver cette modalité comme option à paramétrer, mais ne pas l'assigner à un niveau ou la généraliser sans règle explicite.

Le prix mensuel reste à confirmer. Les dossiers investisseurs historiques et la démo V11 indiquaient 25 USD/mois pour Essentielle, 50 USD/mois pour Pro et 100 USD/mois pour Premium. Ce sont des valeurs historiques, pas une confirmation de la grille mensuelle actuelle. Le Product Owner a évoqué oralement 60 USD et 70 USD mais n'a pas arrêté le barème. Ne pas activer ni afficher de tarif mensuel tant que les montants par niveau ne sont pas confirmés.

Les quotas, services différenciants, nombres de comptes, stockage, usage IA et conditions de dépassement par formule restent à définir séparément. Ne pas inventer de différences fonctionnelles entre les formules.

Le parent ne paie pas l'abonnement de l'établissement. Le payeur est l'établissement, avec la possibilité pour le Préfet et le Directeur Administratif (DA) de déclarer/effectuer le paiement. Le DA ne doit pas être bloqué sous prétexte que le Préfet n'est pas disponible. La gestion du prix, la validation bancaire et l'activation technique doivent rester des permissions distinctes; l'autorité qui confirme définitivement le paiement doit encore être explicitement validée.

Cette décision remplace l'ancienne règle « aucun abonnement SaaS d'établissement » uniquement sur l'existence des offres, leurs montants trimestriels/annuels, les seuils d'effectif et les acteurs autorisés à payer. Elle ne réintroduit ni frais scolaires ordinaires, ni minerval, ni caisse scolaire, ni paiement parent par parent.

Aucune donnée de compte, élève, paiement ou abonnement fictive ne doit être insérée dans Supabase. La démo V12 utilise des données fictives locales uniquement. La grille tarifaire est une décision produit; aucune intégration de paiement réelle, aucun débit, aucun webhook ni activation de production ne sont autorisés sur la seule base de cette décision tarifaire.

Le pilote gratuit de dix établissements mentionné dans la V2 reste un point à concilier avec les nouvelles offres : déterminer si la grille s'applique après le pilote ou à des écoles hors pilote. Ne pas choisir arbitrairement.

## 1.1. Présentation commerciale et avantage du prépaiement annuel

Messages courts à utiliser dans les supports commerciaux :
- **Essentielle** — « L'essentiel pour structurer la gestion de votre établissement jusqu'à 600 élèves. »
- **Pro** — « Plus de capacité pour accompagner la croissance de votre école, de 601 à 1 200 élèves. »
- **Premium** — « Une formule adaptée aux établissements de grande taille, à partir de 1 201 élèves. »
- **Avantage annuel** — « Payez l'année à l'avance et économisez 20 USD par rapport à quatre paiements trimestriels. »

L'économie de 20 USD est exacte pour les trois formules : Essentielle (4×30 = 120, annuel 100), Pro (4×60 = 240, annuel 220), Premium (4×120 = 480, annuel 460). Pour les écoles utilisant la modalité semestrielle, deux paiements de 60 USD totalisent 120 USD, contre 100 USD à l'année, soit également 20 USD d'économie, sous réserve de confirmer l'affectation de cette modalité à leur niveau d'effectif. Ne pas présenter les 20 USD comme une économie par rapport au mensuel : le tarif mensuel n'est pas finalisé.

## 1.2. Hypothèse de travail pour le tarif mensuel — NON VALIDÉE

Le dernier échange oral a fait émerger une piste à vérifier : 60 USD/mois pour un établissement de moins de 1 200 élèves et 70 USD/mois pour un établissement au-dessus de 1 200 élèves. Cette piste ne précise pas clairement la borne à 1 200, ni la cohérence avec trois niveaux de formule. Elle est conservée pour arbitrage interne uniquement. Ne pas l'afficher, la facturer ni la coder comme tarif approuvé tant que le Product Owner ne l'a pas confirmée.

Les documents investisseurs précédents contiennent une grille mensuelle historique de 25/50/100 USD. Elle n'est pas la grille actuelle confirmée.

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

## 6. Rendement brut indicatif — hypothèse de mix 60/30/10

Pour illustrer le chiffre d'affaires brut (et non le bénéfice), on utilise un mix hypothétique de 60 % Essentielle, 30 % Pro et 10 % Premium. Ce mix n'est pas une prévision validée ni une répartition client observée.

- En paiement annuel prépayé : moyenne pondérée = 0,60×100 + 0,30×220 + 0,10×460 = 172 USD/établissement/an.
- En paiement trimestriel (quatre périodes par an) : moyenne pondérée = 0,60×120 + 0,30×240 + 0,10×480 = 192 USD/établissement/an.
- L'annuel prépayé réduit le revenu brut théorique de 20 USD par école et par an par rapport à quatre paiements trimestriels.

| Écoles payantes | Revenu brut annuel si toutes paient annuellement | Revenu brut annuel si toutes paient trimestriellement |
|---:|---:|---:|
| 10 | 1 720 USD | 1 920 USD |
| 20 | 3 440 USD | 3 840 USD |
| 50 | 8 600 USD | 9 600 USD |
| 100 | 17 200 USD | 19 200 USD |

Ces montants sont hors frais de paiement, impôts, support, hébergement, acquisition commerciale, coûts IA, impayés, remises et écoles pilotes gratuites. Ils ne constituent ni un bénéfice net ni une garantie de vente. Les revenus mensuels et semestriels ne sont pas projetés tant que leur barème et leur affectation aux niveaux d'effectif ne sont pas fixés.

## 7. État de réalisation au 29 décembre 2026

- Les décisions tarifaires ont été consignées dans le dépôt GitHub sur la branche `backup/abonnements-2026-12-29`.
- Un inventaire structurel Supabase en lecture seule existe dans le notebook `KING SCHOOL — inventaire sauvegarde structurelle — 2026-12-29`.
- La nouvelle V12 de démonstration a été mise à jour localement et archivée dans le dossier de passation, mais n'a pas été intégrée au code applicatif connecté.
- Le workspace Lovable a refusé la transmission du message d'implémentation pour cause de crédits épuisés. L'application connectée n'a donc pas reçu les changements de tarifs et de permissions.
- Aucun compte ou élève fictif n'a été écrit dans Supabase; aucune migration, aucun paiement et aucun déploiement de production n'ont été effectués.

## 8. Règle de gestion des contradictions

Ordre de référence :
1. Décisions du Product Owner consignées dans ce journal, avec date et statut;
2. Cahier des charges V2 du 28/12/2026 et `BUSINESS_RULES.md`, sauf les clauses explicitement remplacées par ce journal;
3. Cahiers de charges historiques et démos V10/V11, qui ne sont pas des sources d'autorité pour les règles de sécurité ou de facturation.

Toute nouvelle décision orale doit être ajoutée ici ou dans un nouveau journal daté, puis répercutée dans `BUSINESS_RULES.md`, les tâches Trello et les critères de tests.

## 9. Clarification technique — OPT Gateway et OmniRoute (29/12/2026)

Le Product Owner confirme deux passerelles distinctes :
- **OPT Gateway / OPTGateway** pour les paiements autorisés de KING SCHOOL, à commencer par les abonnements SaaS d'établissement. L'intégration démarre en mode test; les clés restent côté serveur; le paiement n'est confirmé que par un webhook signé et contrôlé, jamais par la seule URL de retour. Le rôle Préfet et le DA peuvent initier le paiement; le Parent ne paie pas l'abonnement de l'école.
- **OmniRoute** pour l'orchestration IA. KING SCHOOL dispose d'un agent logique par compte/établissement et de trois modèles candidats : Mistral Large 4, Gemini 3.1 Flash-Lite et DeepSeek V4 Pro. La sélection doit être routée selon l'intention, la complexité et le coût; aucun envoi systématique à tous les modèles.

L'hypothèse de charge IA est de 10 millions de tokens d'entrée et 2 millions de sortie par compte/établissement par mois. Elle reste à mesurer/valider et ne constitue pas encore un quota commercial. La DB/RAG doit rester filtrée par établissement et rôle, avec RLS et autorisations serveur. Aucune donnée ni secret ne doit être exposé aux modèles sans nécessité.

La contribution séparée EquityBCDC de 5 USD/élève/an demeure en standby, sans collecte ni webhook dans le sprint. Les frais scolaires ordinaires restent hors périmètre. Le détail technique, les critères de test et les dépendances sont consignés dans `docs/ARCHITECTURE_IA_OMNIROUTE_OPTGATEWAY_2026-12-29.md`.

Cette clarification corrige les anciennes mentions d'une passerelle IA Lovable et d'une intégration de paiement directe EquityBCDC pour le SaaS.
