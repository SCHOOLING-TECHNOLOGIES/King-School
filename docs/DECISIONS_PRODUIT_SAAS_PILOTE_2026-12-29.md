# Décisions produit et modèle SaaS — KING SCHOOL
Date : 29 décembre 2026
Statut : base de travail validée par le Product Owner pour la phase pilote ; les retours du pilote pourront l'amender.
Dépôt : SCHOOLING-TECHNOLOGIES/King-School — branche de travail `product/saas-pilot-2026-12-29`.

## 1. Modèle économique confirmé

KING SCHOOL est un SaaS B2B dont le client et le payeur contractuel est l'établissement scolaire.

- L'établissement souscrit et paie l'abonnement.
- Le portail Parent est inclus dans l'abonnement de l'établissement ; KING SCHOOL ne vend pas d'abonnement Parent.
- Aucun abonnement ou pack Parent n'est facturé directement par KING SCHOOL.
- Aucun mécanisme de contribution numérique par élève n'est retenu.
- Les frais scolaires ordinaires, le minerval, les soldes de caisse et leur encaissement restent hors périmètre de KING SCHOOL.
- La contribution numérique EquityBCDC précédemment étudiée est abandonnée et ne doit pas être implémentée.
- Les paiements d'abonnement passent par l'API OPT Gateway. Les frais du prestataire sont ajoutés au montant supporté par le payeur afin que SCHOOLING TECHNOLOGIES reçoive le tarif de base net affiché. Le barème réel et les possibilités contractuelles de frais additionnels doivent être confirmés auprès d'OPT Gateway avant activation.

Une école peut éventuellement négocier avec son promoteur une participation parentale distincte plafonnée à 5 USD, notamment pendant le pilote. Ce n'est pas un abonnement KING SCHOOL, ni une contribution par élève due à SCHOOLING TECHNOLOGIES. Le montant exact, l'unité (par famille, par an ou autre), la période, la base juridique, le consentement et le mode de perception doivent être convenus individuellement avec chaque promoteur. Aucun prélèvement automatisé ou écran de paiement parent ne doit être développé avant validation écrite. L'accès parent KING SCHOOL reste inclus dans l'abonnement de l'école.

## 2. Tarifs de travail confirmés

Les prix ci-dessous sont les tarifs de base nets destinés à SCHOOLING TECHNOLOGIES, avant les frais OPT Gateway supportés en supplément par le payeur.

| Formule | Effectif de référence | Trimestriel | Semestriel | Annuel |
|---|---:|---:|---:|---:|
| Essentielle | 1–600 élèves | 30 USD | 55 USD | 100 USD |
| Pro | 601–1 200 élèves | 60 USD | 115 USD | 220 USD |
| Premium | 1 201 élèves et plus | 120 USD | 235 USD | 460 USD |

Périodicités commercialisées : trimestrielle (3 mois), semestrielle (6 mois) et annuelle (12 mois). Pas de périodicité mensuelle dans le lancement actuel.

Économies affichables :
- Annuel contre quatre paiements trimestriels : 20 USD économisés pour chacune des trois formules.
- Annuel contre deux paiements semestriels : 10 USD économisés pour chacune des trois formules.

Message : « Payez l'année à l'avance et économisez 20 USD par rapport à quatre paiements trimestriels. »

Le serveur détermine le tarif à partir de la formule, de la périodicité et de l'effectif validés. Le navigateur ne peut jamais imposer un montant.

## 3. Segmentation hybride : effectif + complexité + niveau de pilotage

L'effectif détermine la formule de référence. Les besoins de pilotage, la structure de l'école et le niveau de service différencient les formules.

### Socle commun dans les trois formules
- Élèves, inscriptions, classes, sections et dossiers.
- Notes, moyennes, bulletins et palmarès selon les règles pédagogiques applicables.
- Présences, justificatifs et discipline.
- Emplois du temps.
- Portail Parent et liens Parent-enfant vérifiés.
- Messagerie école-parents.
- Statistiques scolaires de base.
- Import/export Excel et CSV avec prévisualisation, validation, détection des doublons et rapport d'erreurs.
- Bulletins PDF avec mise en page adaptée à l'impression haute qualité.
- Accès mobile responsive ; le mode hors connexion doit être évalué et livré selon les opérations critiques explicitement testées.
- Export des données de l'établissement et journalisation des actions sensibles.

### Essentielle
Pour un établissement de taille modeste : gestion quotidienne complète, tableaux de bord standards, rapports scolaires usuels et support standard.

### Pro
Pour un établissement avec plus d'effectifs ou une organisation plus complexe : tout le socle Essentielle, avec rapports avancés, indicateurs opérationnels, alertes d'exception, pilotage plus détaillé des équipes et permissions plus granulaires.

### Premium
Pour les établissements de grande taille, complexes scolaires ou promoteurs multi-sites : tout Pro, avec tableau de bord consolidé multi-établissements, indicateurs stratégiques, vues comparatives, permissions personnalisées et support prioritaire.

Ces différences sont une spécification commerciale de travail. Elles devront être traduites en capacités précises et recettées avant publication des fiches tarifaires. Aucune fonction du socle scolaire ne doit être artificiellement retirée des petites formules.

### Tolérance d'effectif
Les seuils 600 et 1 200 restent les capacités de référence. Pour protéger les écoles déjà clientes :
- aucun changement de formule ni de tarif en cours de période à cause d'une inscription supplémentaire ;
- mesure de l'effectif actif à l'échéance, à partir des inscriptions actives, hors dossiers archivés, sortis et doublons ;
- une marge de croissance pouvant aller jusqu'à 10 % au-dessus du seuil peut être accordée à une école déjà abonnée pour une période de renouvellement de grâce ;
- au-delà de cette marge, le passage à la formule suivante se fait à la prochaine échéance, après notification et validation du promoteur ;
- la règle exacte de renouvellement de grâce et le comptage doivent être paramétrables et testés pendant le pilote.
Les nouveaux établissements sont classés selon les tranches de référence du tableau.

## 4. Modules financiers et secrétariat

Le produit standard ne comprend pas la caisse, le minerval, les soldes, les reçus de frais scolaires ni la comptabilité générale.

La comptabilité complète et certains processus de secrétariat peuvent être proposés sur mesure, sur demande et avec devis/contrat distinct. L'accès est activé au cas par cas par le promoteur ; seuls les rôles expressément autorisés (notamment DA et promoteur selon le contrat) peuvent consulter les informations financières. Aucun accès enseignant/parent par défaut. Cloisonnement, RLS, permissions serveur et audit dédiés obligatoires.

La standardisation ne doit pas introduire de données financières sensibles dans les tableaux de bord courants. Un statut externe en lecture seule n'est pas autorisé tant que ses sources, permissions et périmètre ne sont pas définis.

## 5. IA — OmniRoute

OmniRoute est la passerelle IA. Aucun appel modèle depuis le navigateur et aucun recours obligatoire à une passerelle IA Lovable.

Modèles candidats et rôles de départ :
- Mistral Large 4 : assistant principal de pédagogie, aide aux enseignants, explications, préparation de supports et appréciations à faire valider par l'humain.
- Gemini 3.1 Flash-Lite : tâches rapides à volume élevé, classification, résumé, extraction structurée et traductions.
- DeepSeek V4 Pro : raisonnements plus complexes, analyses techniques/agentiques et fallback selon les résultats du benchmark.

Les identifiants réels des modèles doivent être vérifiés dans le catalogue OmniRoute. Le routage est basé sur la tâche, la complexité, la latence, le coût et la disponibilité. Ne pas appeler les trois modèles pour chaque requête.

Promesse commerciale : IA intégrée et usage généreux, sans compteur de tokens ni quota restrictif affiché dans l'interface au lancement. Protection interne obligatoire : fair use, limitation de débit, budgets/coûts internes par établissement, surveillance des anomalies, alertes, fallback et mécanisme de suspension technique en cas d'abus manifeste. Les plafonds internes sont des garde-fous d'exploitation et ne doivent pas être présentés comme des quotas publics sans nouvelle décision.

Un agent logique par établissement. RAG, outils et requêtes sont limités aux données que l'utilisateur a le droit de consulter. L'IA ne publie ni ne valide directement les notes, bulletins, présences, sanctions, paiements ou décisions administratives. Les données nominatives de mineurs sont minimisées et ne sont envoyées aux fournisseurs que si nécessaire et autorisé.

## 6. Pilote, onboarding et accompagnement

Pendant la phase pilote, l'onboarding initial, le premier import raisonnable des données, la configuration et la première formation sont fournis sans frais supplémentaires afin de mesurer l'adoption et de recueillir les retours. Aucun tarif définitif de formation ou d'accompagnement post-pilote n'est fixé. Les formations additionnelles, migrations de données complexes et suivis personnalisés pourront être proposés ensuite comme services distincts, après mesure du coût réel et décision collective.

Le pilote n'implique pas une gratuité SaaS générale. Les conditions commerciales de chaque école pilote doivent être convenues avec le promoteur et consignées.

## 7. Journalisation, données et confiance

- Les actions sensibles sont journalisées de façon append-only dans le périmètre de l'établissement.
- Les journaux techniques centraux restent protégés ; l'interface d'un établissement ne montre que ses propres événements.
- Un enseignant ne voit que les événements nécessaires à son activité et/ou ses propres actions selon le rôle défini.
- Le promoteur garde la propriété et la maîtrise des données de son établissement ; les accès externes/institutionnels ne sont jamais implicites.
- Export, sauvegarde et restauration doivent être testés.
- Aucune donnée de production ne doit être utilisée comme donnée de démonstration ou fixture.

## 8. Conditions d'intégration de paiement OPT Gateway

- API OPT Gateway côté serveur uniquement.
- Checkout ou session créée par le serveur après recalcul du prix.
- Frais de service du prestataire ajoutés au payeur, dans la limite de ce que permet le contrat et la réglementation applicable.
- Confirmation exclusivement après vérification documentée de l'événement bancaire, signature, montant, devise, référence et idempotence.
- Le retour navigateur n'est jamais une preuve de paiement.
- Mode test/sandbox jusqu'à validation signée du Product Owner.
- Aucun secret dans le dépôt, les variables VITE_ ou les journaux.
- Les noms de champs, événements et signatures doivent suivre la documentation officielle du marchand ; ne pas inventer d'endpoint.

## 9. Mesures de réussite du pilote

Mesurer par établissement :
- temps de préparation et d'impression des bulletins avant/après ;
- part des notes saisies directement par les enseignants, sans ressaisie ;
- taux de dossiers importés sans correction manuelle ;
- parents activés et réellement actifs ;
- usage hebdomadaire des espaces direction/enseignants ;
- incidents de synchronisation, pertes de saisie et conflits ;
- temps de réponse support et coût réel d'onboarding ;
- coût IA par établissement et qualité des réponses ;
- renouvellement/engagement financier du promoteur.

## 10. Décisions qui restent explicitement à arbitrer après le pilote

- modalités exactes de la participation parentale éventuelle plafonnée à 5 USD ;
- règle définitive de tolérance de croissance de 10 % ;
- limites exactes des rapports et droits par formule ;
- conditions de comptabilité/secrétariat sur mesure ;
- politique de formation et support payant après le pilote ;
- dépenses IA internes et politique de fair use à partir des coûts réels ;
- activation réelle d'OPT Gateway après les tests, le marchand et la validation contractuelle.

Ce document remplace, pour les points ci-dessus, les anciennes clauses décrivant une contribution numérique par élève ou l'absence d'abonnement SaaS. Il n'autorise aucune migration ou mise en production à lui seul.
