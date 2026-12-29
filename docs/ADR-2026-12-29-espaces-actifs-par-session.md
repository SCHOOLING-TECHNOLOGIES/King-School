# ADR — Espaces actifs indépendants par session

- **Statut :** décision produit validée
- **Date :** 29 décembre 2026
- **Version produit :** KING SCHOOL V2.0
- **Décision :** option B — un compte, plusieurs espaces attribués, un espace actif indépendant par session Supabase Auth.
- **Responsable de la décision :** Product Owner / responsable sécurité.

## 1. Décision

KING SCHOOL conserve une identité unique par personne et une authentification unique par téléphone/mot de passe. Un même compte peut disposer de plusieurs appartenances autorisées. Chaque session d'authentification possède toutefois son propre contexte actif.

Exemple : la session ouverte sur l'iPhone peut utiliser l'espace Parent tandis que la session ouverte sur l'ordinateur utilise l'espace Directeur administratif. Changer d'espace sur l'iPhone ne doit pas modifier le contexte de la session ordinateur.

Le périmètre technique est **la session Supabase Auth**, identifiée par le claim signé `session_id`, et non une empreinte matérielle. En pratique, une connexion distincte sur l'iPhone et une autre sur l'ordinateur créent des sessions distinctes. Les onglets qui partagent le même jeton/la même session partagent aussi le même contexte.

Dans une session donnée, un seul rôle/contexte est actif à la fois. Le compte peut cependant avoir plusieurs rôles attribués. Le cumul professionnel DA + DE reste limité aux règles V2.0 et ne crée jamais une fusion de permissions.

## 2. Fondement technique

Supabase Auth fournit un claim JWT `session_id` de type UUID identifiant de manière unique une session. La documentation indique qu'un utilisateur peut avoir plusieurs sessions actives sur plusieurs appareils, chacune avec son propre identifiant.

Références officielles :
- https://supabase.com/docs/guides/auth/sessions
- https://supabase.com/docs/guides/auth/jwt-fields
- https://supabase.com/docs/guides/database/postgres/row-level-security

Le middleware KING SCHOOL vérifie déjà les claims du jeton avec `supabase.auth.getClaims(token)` et transmet les claims au contexte serveur. Le claim `session_id` doit être validé et transmis au résolveur du contexte actif. La valeur ne doit jamais être acceptée depuis un champ JSON, un paramètre d'URL, localStorage ou un en-tête personnalisé fourni librement par le client.

## 3. Modèle cible

### 3.1 Attributions de rôles

`roles_attribues` devient la source de vérité des appartenances attribuées à un utilisateur. Une ligne représente une attribution de rôle et sa portée.

Champs minimaux à confirmer lors de la conception Lovable :
- `user_id` : utilisateur auquel le rôle est attribué ;
- `role` : rôle KING SCHOOL ;
- `etablissement_id` : école concernée, nullable uniquement pour les rôles réellement globaux ou le rôle Parent selon le modèle métier ;
- métadonnées d'attribution/révocation utiles à l'audit.

Les combinaisons restent régies par `rolesCompatibles` et BUSINESS_RULES.md. Le rôle Parent peut être rattaché à des enfants de plusieurs établissements ; cette appartenance ne donne jamais un accès général aux écoles. Les lectures Parent restent limitées aux enfants effectivement liés et aux données publiées. Les rôles du personnel restent limités à l'établissement et aux fonctions autorisées.

### 3.2 Contexte actif de session

Créer une table interne, idéalement dans le schéma non exposé `private`, de type `user_session_contexts`, avec au minimum :
- `session_id UUID PRIMARY KEY`, référencé à `auth.sessions(id)` avec suppression en cascade si la contrainte est compatible avec le cycle de vie Supabase ;
- `user_id UUID NOT NULL`, référencé à `auth.users(id)` ;
- `active_role app_role NOT NULL` ;
- `etablissement_id UUID NULL` ;
- `updated_at TIMESTAMPTZ NOT NULL`.

Une session ne possède qu'une ligne active. Le contexte est lu à partir de `auth.jwt()->>'session_id'` et de `auth.uid()`, puis relié à une attribution toujours valide. La table n'est jamais directement lisible ou modifiable par `anon` ou `authenticated`. Les accès passent par des fonctions internes/RPC à droits minimaux.

La présence d'un contexte ne suffit pas : à chaque résolution, vérifier que le profil est actif, que la session appartient au même utilisateur, que l'attribution existe toujours et que l'établissement est actif/non suspendu. Si le contrôle échoue, refuser l'accès.

### 3.3 Sélecteur d'espace

Le serveur retourne les espaces réellement attribués à l'utilisateur et le contexte actif de **la session courante**.

Le changement d'espace :
1. reçoit le rôle demandé et, si nécessaire, l'établissement cible ;
2. extrait `user_id` et `session_id` du jeton Supabase vérifié ;
3. vérifie l'attribution, les règles de cumul, l'état du compte et de l'école ;
4. met à jour uniquement la ligne associée à cette session ;
5. écrit un événement d'audit minimal si requis par les règles de journalisation ;
6. renvoie le nouveau contexte ; le client recharge ses données et routes autorisées.

Le client ne fournit jamais `session_id` comme autorité et ne peut pas demander un rôle ou un établissement non attribué.

## 4. Adaptation des fonctions et politiques

Les éléments actuels suivants utilisent encore un rôle global par compte et doivent être adaptés avant activation :
- `obtenirContexte` lit actuellement `user_roles` par `user_id` ;
- `choisirRoleActif` appelle `choisir_role_actif(_user_id, _role)` ;
- `chargerActeur` charge le rôle global dans `user_roles` ;
- `private.current_etablissement_id()` lit actuellement `user_roles` ;
- `private.has_role(_user_id, _role)` vérifie actuellement `user_roles`.

Cible :
- garder des signatures compatibles quand cela est possible, mais faire résoudre les fonctions RLS à partir du contexte de la session courante ;
- ajouter une fonction interne unique de résolution du contexte (`user_id + session_id + rôle actif + établissement`) ;
- faire utiliser ce contexte par les fonctions serveur, y compris celles qui emploient le client `service_role`, car celui-ci contourne RLS ;
- ne jamais laisser `user_roles.role` devenir un repli silencieux en cas de contexte absent ;
- refuser par défaut toute requête métier quand la session ne possède pas encore de contexte valide ;
- revalider l'appartenance et l'état du compte/école à chaque opération sensible.

Les règles RLS doivent rester spécifiques à chaque ressource. Le rôle actif ne remplace jamais les contrôles d'appartenance Parent-enfant, d'affectation enseignant-classe-matière, de publication, d'établissement ou de ressource ciblée.

## 5. Écarts constatés sur la base connectée — prérequis

Lecture du schéma distant le 29 décembre 2026 :
- `public.user_roles` contient actuellement une contrainte `UNIQUE(user_id)` : elle matérialise un seul rôle global par compte.
- `public.roles_attribues` n'a pas été trouvé dans `information_schema.columns` ; le code l'interroge pourtant déjà et prévoit un repli sur l'ancien rôle unique.
- l'enum distant `app_role` observé dans la table `user_roles` ne contient pas les valeurs `admin` et `minedu_admin` présentes dans le code TypeScript et attendues par les règles V2.0.
- `private.current_etablissement_id()` et `private.has_role()` lisent encore `public.user_roles` sans notion de session.
- La vérification de catalogue au 29 décembre n'a trouvé aucune surcharge `choisir_role_actif(uuid, app_role)` ni `choisir_role_actif(uuid, text)` dans les schémas `public` ou `private`, alors que le code TypeScript appelle cette RPC. Son absence doit être résolue dans le flux Lovable ; le code ne doit pas supposer qu'elle existe.

Ces écarts doivent être réconciliés avant toute activation de l'option B. Ils interdisent de considérer le choix d'architecture comme déjà déployé.

## 6. Tests d'acceptation obligatoires

### Isolation entre sessions
1. Créer un compte de test avec deux rôles attribués et deux sessions Supabase distinctes S1 et S2.
2. Sélectionner Parent dans S1 et Directeur administratif dans S2.
3. Vérifier que S1 lit uniquement les données Parent prévues et que S2 voit uniquement les fonctions DA autorisées.
4. Changer S1 de Parent à un autre rôle autorisé : le contexte de S2 doit rester inchangé.
5. Actualiser/renouveler séparément les deux sessions : chaque session doit retrouver son propre contexte.

### Anti-usurpation et refus par défaut
6. Tenter de fournir le `session_id` de S2 dans le corps ou l'URL d'une requête S1 : la valeur doit être ignorée et aucun accès supplémentaire accordé.
7. Demander un rôle non attribué ou un établissement non lié : refus.
8. Supprimer/révoquer une attribution ou suspendre le compte/établissement : les opérations correspondantes sont refusées, même si une ancienne ligne de contexte existe.
9. Utiliser une session déconnectée/révoquée : son contexte ne doit plus autoriser l'accès.
10. Sans contexte de session valide, aucune politique ne doit retomber sur le rôle global historique.

### Respect des frontières métier
11. Parent : uniquement ses enfants liés, plusieurs écoles possibles, uniquement les informations publiées/clôturées prévues par V2.0.
12. Enseignant : uniquement ses classes et matières affectées.
13. Deux écoles A/B : aucun accès croisé pour les rôles de personnel.
14. DA + DE : cumul autorisé uniquement pour le même établissement ; le changement de rôle dans S1 ne modifie pas S2.
15. Les fonctions serveur utilisant `service_role` répètent les contrôles d'acteur, session, rôle, école et ressource.
16. Les notifications et l'Outbox hors ligne conservent leur espace d'origine ; un changement de contexte ne doit pas rejouer une commande sous un autre rôle sans revalidation explicite.

Résultats attendus : tests positifs et négatifs automatisés, tests d'intégration RLS/REST, preuve pour deux établissements et deux sessions, build et suite de tests au vert.

## 7. Séquence de mise en œuvre et garde-fous

1. Réconcilier le schéma réel, les migrations, `app_role`, les attributions et les fonctions avant de rédiger le SQL final.
2. Préparer le changement dans le flux Lovable prévu par `AGENTS.md`. Ne pas éditer manuellement `supabase/migrations/` ou `drizzle/` depuis GitHub.
3. Créer/backfiller les attributions à partir des rôles historiques sans perdre de droits ni élargir les accès.
4. Créer le stockage interne du contexte de session et les fonctions de lecture/changement.
5. Adapter le middleware, `obtenirContexte`, `choisirRoleActif`, `chargerActeur`, les helpers RLS et les fonctions privilégiées.
6. Tester d'abord sur une base de développement/branche isolée avec comptes et écoles fictifs.
7. Exécuter les Security Advisors, les tests REST/RLS et les scénarios de révocation.
8. Faire approuver le diff et le rapport de tests par le responsable sécurité/produit avant application sur Supabase connecté.

**Aucune migration Supabase de production n'est autorisée par cette ADR seule.** La décision option B est approuvée ; le schéma, les politiques et le code ne seront promus qu'après revue et preuves de test.

## 8. Points à mettre à jour dans la documentation projet

- Corriger dans `AGENTS.md` la formulation « `user_roles` contient le rôle actif du compte » : l'état actif devient propre à la session.
- Mettre à jour le commentaire/type de `Contexte` et les contrats de `obtenirContexte` / `choisirRoleActif`.
- Conserver BUSINESS_RULES.md comme source métier : les rôles autorisés, les limites Parent, les limites d'école et les interdictions restent inchangés.
- Décrire la session active dans le cahier de sécurité et les scénarios de notification/hors ligne.

