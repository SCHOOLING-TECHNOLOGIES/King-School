# Architecture des intégrations — KING SCHOOL
Date : 29 décembre 2026
Statut : décisions d'architecture et critères de mise en œuvre pour le pilote. Les clés, identifiants marchands et secrets ne doivent jamais apparaître dans Git, Trello, le navigateur ou les prompts.

## 1. Deux passerelles différentes

| Domaine | Solution retenue | Rôle |
|---|---|---|
| Paiements | **OPT Gateway / OPTGateway** | Créer et suivre les paiements autorisés de l'application, en commençant par l'abonnement SaaS des établissements. |
| Intelligence artificielle | **OmniRoute** | Point d'entrée unique côté serveur qui route les demandes IA vers les fournisseurs et modèles configurés. |

Ne pas inverser ces responsabilités. Ne pas utiliser la passerelle IA pour les paiements. Ne pas conserver l'ancienne référence à la passerelle IA Lovable pour les appels modèles. OPT Gateway n'est pas le moteur IA; OmniRoute n'est pas un prestataire de paiement.

## 2. IA — OmniRoute et trois modèles

### Décision produit
KING SCHOOL utilise **un agent logique par compte/établissement, avec trois modèles disponibles (« trois cerveaux »)**. OmniRoute est la couche de routage commune. L'application ne doit pas envoyer chaque requête simultanément aux trois modèles par défaut : la sélection du modèle se fait selon l'intention, le niveau de complexité, la latence, la disponibilité et le budget.

Modèles retenus comme base de travail :
- **Mistral Large 4** — modèle principal candidat pour le raisonnement général, les demandes complexes et les interactions nécessitant des outils.
- **Gemini 3.1 Flash-Lite** — candidat pour les tâches rapides et à fort volume : classification, reformulation, résumés et traductions.
- **DeepSeek V4 Pro** — candidat pour les tâches agentiques et les raisonnements techniques/complexes, ou comme solution de repli selon les résultats des essais.

Cette répartition des rôles est une stratégie initiale à mesurer en POC, pas une promesse de qualité ni une obligation de solliciter tous les modèles. Vérifier les IDs réellement exposés dans le catalogue du déploiement OmniRoute avant de les configurer :
- Mistral : `mistral-large-4`
- Gemini : `gemini-3.1-flash-lite`
- DeepSeek : `deepseek-v4-pro`

Le préfixe de fournisseur dans OmniRoute dépend de la connexion réellement créée (par exemple `provider/model`) : ne pas supposer un préfixe fixe si le catalogue le retourne autrement.

### Architecture d'appel
1. Le navigateur appelle uniquement une fonction serveur KING SCHOOL authentifiée.
2. La fonction serveur détermine le compte/établissement actif et vérifie le rôle et les permissions.
3. Le serveur envoie à OmniRoute une requête authentifiée avec l'alias ou le modèle autorisé.
4. OmniRoute route vers le fournisseur configuré, applique les stratégies de disponibilité/fallback retenues et retourne la réponse.
5. KING SCHOOL enregistre les métriques utiles : établissement, utilisateur/role, modèle choisi, tokens entrée/sortie, latence, résultat/erreur et coût si disponible.

OmniRoute doit être hébergé et protégé côté serveur. L'URL interne, la clé d'accès à OmniRoute et les clés Mistral/Google/DeepSeek ne sont jamais exposées dans le bundle navigateur. Les clés fournisseurs sont conservées dans le stockage de secrets du service; l'application ne reçoit que le secret interne nécessaire à l'appel serveur. Exiger l'authentification des requêtes proxy et tester le contrôle d'accès du service.

### Données, DB et RAG
- Le RAG interroge uniquement les données/documentations accessibles au compte et au rôle courant.
- Chaque recherche doit être filtrée côté serveur avec l'identifiant d'établissement et les relations Parent-enfant autorisées; le modèle ne choisit jamais lui-même le périmètre d'accès.
- RLS et les autorisations serveur restent obligatoires avant toute récupération et avant tout outil/écriture.
- Aucune donnée d'une école ne doit apparaître dans le contexte d'une autre école. Tester deux établissements et des comptes Parent séparés.
- Ne pas transmettre les secrets, mots de passe, jetons d'accès ou informations non nécessaires dans les prompts. Réduire/masquer les données personnelles lorsqu'elles ne sont pas utiles.
- Les réponses IA ne peuvent pas publier, modifier ou valider des notes, bulletins, présences ou sanctions sans un workflow serveur métier explicitement autorisé.

### Budget et observabilité
L'hypothèse de planification actuelle est **10 millions de tokens d'entrée + 2 millions de tokens de sortie par compte/établissement et par mois**. C'est un plafond de travail à confirmer après mesure, pas un droit commercial déjà inclus dans les formules ni une prévision de coût.
- Comptabiliser entrée et sortie séparément par établissement et par modèle.
- Prévoir des seuils d'alerte et une vue d'usage; conserver le coût réel selon les tarifs de chaque fournisseur.
- Toute limite technique doit être appliquée côté serveur. Ne pas inventer de quota distinct par formule Essentielle/Pro/Premium sans décision du Product Owner.
- En cas de dépassement ou de panne, afficher un état explicite et journaliser l'échec; ne jamais contourner les contrôles RLS ni bloquer les fonctions scolaires critiques de manière implicite.

### POC et critères de sortie IA
- Tester les trois connexions réelles dans OmniRoute et confirmer les IDs modèles.
- Vérifier réponses, format structuré, appels d'outils si utilisés, erreurs, délais, timeouts et fallback.
- Vérifier que la comptabilisation des tokens remonte jusqu'au bon établissement.
- Prouver l'isolation RAG sur deux écoles et un compte Parent.
- Confirmer le coût mesuré d'un jeu de scénarios représentatif avant de figer un quota facturable.
- Aucun déploiement de clé fournisseur dans le client; aucune donnée de test dans Supabase production.

## 3. Paiements — OPT Gateway

### Périmètre
OPT Gateway est le fournisseur technique de paiement retenu pour le parcours de paiement SaaS de KING SCHOOL. Il centralise les moyens activés sur le compte marchand (mobile money, illicocash, carte et autres moyens proposés par le compte). L'intégration doit commencer en **mode test**. Les tarifs SaaS restent libellés en USD; utiliser `USD` pour la session de paiement, sauf décision explicite ultérieure de proposer une conversion CDF. Aucun taux de change ne doit être inventé.

Grille SaaS confirmée :
| Formule | Effectif | Trimestre | Année |
|---|---:|---:|---:|
| Essentielle | 1–600 | 30 USD | 100 USD |
| Pro | 601–1 200 | 60 USD | 220 USD |
| Premium | 1 201+ | 120 USD | 460 USD |

Le montant et la devise doivent être calculés/validés côté serveur à partir de la formule réelle et de la périodicité; jamais acceptés tels quels depuis le navigateur. Le payeur est l'établissement. Préfet et DA peuvent initier/déclarer le paiement; Parent est refusé.

### Parcours recommandé
1. Le client authentifié demande à KING SCHOOL de payer l'abonnement.
2. Le serveur vérifie l'effectif, la formule, le prix, la périodicité et le rôle Préfet/DA.
3. Le serveur crée une session de checkout OPT Gateway avec montant, devise USD, description et référence unique non sensible.
4. Le client est redirigé vers l'URL de checkout retournée.
5. Le serveur reçoit le webhook; vérifie la signature cryptographique sur le corps brut avec `OPTGATEWAY_WEBHOOK_SECRET`.
6. Le serveur traite uniquement l'événement de succès attendu (notamment `checkout.session.completed` pour le checkout), vérifie référence, montant, devise et rattachement à l'abonnement, puis marque le paiement comme confirmé.
7. Le traitement est idempotent : un événement rejoué ou une même référence ne doit pas créer une seconde activation/transaction.
8. L'URL de retour navigateur n'est jamais une preuve de paiement. À la page de retour, consulter le statut réel côté serveur/OPT Gateway; un paramètre `status=succeeded` fourni par le client ne suffit pas.

### Secrets et sécurité
- Secrets attendus côté serveur : `OPTGATEWAY_KEY` (clé `sk_test_` au début) et `OPTGATEWAY_WEBHOOK_SECRET` (secret de signature).
- Aucun secret dans Git, le code client, Vercel public variables, Trello ou messages. Configurer via le gestionnaire de secrets/environnement approprié.
- Conserver le corps brut de la requête pour la vérification de signature; refuser les signatures invalides.
- Réconcilier l'ID événement, l'ID session, la référence interne, l'établissement, le montant, la devise et la périodicité.
- Prévoir les scénarios paiement en attente, abandonné, échoué, réussi, webhook dupliqué, webhook invalide, délai opérateur et retour navigateur falsifié.
- Le mode test doit utiliser les clés de test et numéros de test; aucune transaction réelle ni activation live dans ce lot.

### Exclusions
- Les frais scolaires ordinaires, le minerval et la caisse scolaire restent hors périmètre.
- La contribution distincte EquityBCDC de 5 USD/élève/an reste en attente; aucune collecte, transaction, webhook ni activation de ce lot ne doit être démarrée dans ce sprint. Si le lot est réactivé plus tard, le canal technique sera réexaminé dans le cadre de cette architecture, sans présumer d'une intégration directe EquityBCDC.
- Ne pas bloquer automatiquement notes, bulletins ou accès aux données scolaires en cas d'abonnement en attente/impayé sans règle métier validée.

### Points à obtenir avant le vrai mode live
- Compte marchand OPT Gateway vérifié et moyens de paiement USD activés.
- Clé de test et secret webhook configurés dans le gestionnaire de secrets.
- Politique de frais confirmée : frais ajoutés au payeur ou absorbés par SCHOOLING TECHNOLOGIES. Le prix affiché doit être cohérent avec ce choix.
- Recette de bout en bout et validation explicite du Product Owner avant tout passage à `sk_live_`.

## 4. Documentation officielle utilisée
- OPT Gateway : https://docs.optgateway.com/
- OPT Gateway — présentation et intégration : https://optgateway.com/
- OmniRoute — guide fournisseurs : https://github.com/kosaai/omniroute/blob/release/v3.8.53/docs/getting-started/PROVIDERS-GUIDE.md
- OmniRoute — référence API : https://github.com/kosaai/omniroute/blob/release/v3.8.53/docs/reference/API_REFERENCE.md
- Mistral Large 4 : https://docs.mistral.ai/models/mistral-large-4-0
- Gemini 3.1 Flash-Lite : https://docs.cloud.google.com/gemini/platform/models/gemini/3-1-flash-lite
- DeepSeek V4 Pro : https://api-docs.deepseek.com/quick_start/pricing/
