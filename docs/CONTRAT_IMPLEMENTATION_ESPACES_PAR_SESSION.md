# Contrat d'implémentation — contexte d'espace par session

Ce document complète l'ADR `ADR-2026-12-29-espaces-actifs-par-session.md`. Il sert de contrat de réalisation pour Lovable et les développeurs. Il ne constitue pas une migration exécutable.

## 1. Portée de l'option B

- Une identité King School correspond à un utilisateur Supabase Auth.
- Un utilisateur peut avoir plusieurs appartenances autorisées.
- Chaque session Supabase Auth possède son propre contexte actif.
- Le contexte d'une session est identifié par le `session_id` signé dans son JWT.
- Une seule valeur de rôle/contexte est active par session à un instant donné.
- Deux sessions de la même identité peuvent avoir des espaces actifs différents.
- Plusieurs onglets qui partagent la même session partagent aussi le même contexte.
- L'application ne doit pas prétendre fournir une indépendance par onglet tant que le même jeton est partagé.

Supabase documente que les utilisateurs peuvent avoir plusieurs sessions actives sur plusieurs appareils et que chaque JWT porte un claim `session_id` UUID qui correspond à `auth.sessions.id`. Par défaut, plusieurs sessions peuvent être actives. Il faut vérifier que l'option « Single session per user » n'est pas activée si l'objectif est de garder simultanément iPhone et ordinateur connectés.

Source : https://supabase.com/docs/guides/auth/sessions

## 2. Modèle d'appartenance : ne pas confondre rôle et école

Le modèle ne doit pas se limiter à `user_id + role` si un membre du personnel peut exercer le même rôle dans plusieurs établissements.

### Personnel
Une attribution professionnelle doit être portée par une affectation déterminée :
- utilisateur ;
- rôle professionnel ;
- établissement ;
- statut actif/révoqué ;
- dates ou métadonnées d'audit si requises.

La contrainte d'unicité doit empêcher les doublons de la même affectation, sans empêcher un utilisateur d'exercer le même rôle dans une autre école. À titre de modèle logique : unicité sur `(user_id, role, etablissement_id)`.

### Parent
Le rôle Parent ne doit jamais devenir une permission globale de lecture scolaire. Les accès Parent doivent être résolus au travers des liens actifs de `student_parents` vers les élèves, puis vers leur établissement. Le Parent peut donc avoir des enfants dans plusieurs écoles sans obtenir l'accès général aux écoles, classes ou profils d'autres élèves.

Le contexte Parent peut être global (tous les enfants liés) ou ciblé sur l'école de l'enfant sélectionné. Si une école est choisie dans le contexte, l'accès reste strictement limité aux enfants liés de cette école. Ce choix d'UX ne change pas le contrôle d'accès obligatoire par enfant.

### Rôles cumulables
La règle métier actuelle n'autorise qu'un cumul professionnel DA + DE. Le rôle actif sélectionné par une session ne doit pas permettre d'utiliser l'union de leurs permissions si la règle produit prévoit un seul rôle actif à la fois. Les droits sont ceux du rôle actif, pour l'affectation scolaire active de la session.

Les rôles Plateforme et Ministère conservent leurs portées globales spécifiées par V2.0, mais le rôle Ministère reste limité aux vues et statistiques agrégées.

## 3. Structure logique du contexte de session

Le stockage interne du contexte devrait contenir :
- `session_id UUID` : identifiant unique de la session Supabase ;
- `user_id UUID` : propriétaire de la session ;
- une référence à l'affectation sélectionnée (id d'affectation) ou à un couple rôle/établissement strictement validé ;
- `active_role` et `etablissement_id` comme valeurs dénormalisées facultatives si elles facilitent la résolution ;
- `updated_at`.

Contraintes logiques :
- clé primaire ou unicité sur `session_id` ;
- cohérence `user_id` propriétaire de la session ;
- contrainte FK vers `auth.sessions(id)` uniquement après validation que le schéma et le cycle de vie Supabase le permettent ;
- stockage dans un schéma non exposé ;
- aucun accès direct des rôles `anon` et `authenticated` aux lignes de contexte ;
- lecture et modification uniquement par des fonctions internes minimales.

Ne pas figer le nom de la table ni la migration avant d'avoir analysé les dépendances et la convention de schéma Lovable. Le contexte peut aussi être modélisé par une fonction/RPC et une table privée existante si l'équipe justifie cette option.

## 4. Validité de session

Le middleware vérifie la signature et la validité du JWT via `supabase.auth.getClaims(token)`. Le claim `session_id` doit être extrait des claims vérifiés, jamais de la requête client.

Pour les actions sensibles, prévoir une vérification de présence de la session dans `auth.sessions` afin de détecter une déconnexion : Supabase indique qu'une déconnexion supprime les sessions affectées de cette table. Attention : Supabase précise aussi que les lignes peuvent rester présentes après dépassement du délai d'inactivité ou de la durée maximale. La présence de la ligne ne suffit donc pas à prouver à elle seule que la session respecte ces limites. Les vérifications de durée doivent s'appuyer sur l'expiration du JWT et sur les paramètres Auth réellement configurés.

Ne pas activer un contrôle DB de session sur chaque lecture non sensible sans évaluation de performance. Définir une matrice de contrôles : actions sensibles (écriture, lecture très sensible, changement d'espace, notifications sensibles) avec vérification stricte ; lectures ordinaires avec JWT court et contexte RLS cohérent, selon le niveau de risque validé.

Source : https://supabase.com/docs/guides/auth/sessions

## 5. Contrats serveur

### Middleware d'authentification
Le contexte serveur doit inclure au minimum :
- `userId` issu de `claims.sub` ;
- `sessionId` issu de `claims.session_id` ;
- les claims vérifiés utiles, sans recopier de données contrôlables par l'utilisateur.

Un jeton sans `session_id` valide est refusé pour les routes métier V2.0 après vérification de compatibilité du client Auth.

### Obtention du contexte
`obtenirContexte` doit retourner :
- l'identité de l'utilisateur ;
- la liste des espaces auxquels il est réellement rattaché ;
- le contexte actif correspondant uniquement à la session courante ;
- l'état du compte et de l'établissement ;
- une erreur bloquante si le contexte enregistré est absent ou invalide, selon la stratégie de première connexion définie.

### Changement d'espace
`choisirRoleActif` doit être remplacé ou adapté pour :
1. obtenir `userId` et `sessionId` du middleware ;
2. valider l'espace/affectation demandée côté serveur ;
3. vérifier le profil actif et le statut de l'établissement ;
4. mettre à jour la seule ligne de contexte de cette session ;
5. journaliser l'opération selon le schéma de journalisation et sans inscrire les jetons ;
6. renvoyer le contexte afin que le client recharge routes et caches.

Un `etablissement_id` envoyé par le navigateur n'est jamais une preuve d'appartenance. Il doit être validé contre une affectation professionnelle ou un lien Parent-enfant actif.

### Chargeur d'acteur
`chargerActeur` ne doit plus lire un rôle global dans `user_roles`. Il doit résoudre le rôle et l'établissement actifs à partir de `userId + sessionId`, puis revérifier l'affectation, le profil, l'établissement et la ressource. Toute fonction qui utilise `supabaseAdmin`/service_role doit effectuer ces contrôles avant son opération, car service_role contourne RLS.

### Helpers RLS
Les helpers actuels `private.current_etablissement_id()` et `private.has_role()` consultent `public.user_roles` globalement. Leur logique doit être revue pour s'appuyer sur le contexte de session courant. Le comportement par défaut en l'absence de contexte valide est le refus.

Les helpers RLS ne peuvent pas être remplacés par un simple test du rôle actif : chaque table conserve ses propres conditions de portée (école, enfant lié, classe/matière affectée, publication, état actif, etc.).

## 6. Cache, navigation, notifications et hors ligne

- Après changement d'espace, invalider les caches TanStack Query/Router dépendant du contexte avant de rendre le nouvel espace.
- Ne jamais réutiliser une réponse API obtenue sous un ancien contexte dans le nouveau.
- Le sélecteur affiche uniquement les espaces retournés par le serveur.
- Une notification est liée à l'espace et à l'établissement/ressource d'origine ; à l'ouverture, recalculer les droits actuels.
- Une commande hors ligne conserve l'identité, l'espace, l'établissement, le type de commande, l'identifiant idempotent et la version. Au retour réseau, l'autorisation est recalculée et la commande est rejetée si le rôle/l'affectation ne sont plus valides.
- Un changement d'espace ne doit pas convertir silencieusement une commande hors ligne en commande d'un autre rôle.

## 7. Plan de test minimal

### Deux sessions
Créer deux sessions Auth distinctes pour le même compte de test :
- S1 : rôle Parent, contexte Parent ;
- S2 : rôle professionnel, établissement A.

Puis changer S1. S2 ne doit pas changer. Le test doit lire le contexte via le serveur et effectuer des appels métier, pas seulement comparer les valeurs d'interface.

### Isolation école
Créer écoles A et B et des comptes tests dédiés.
- Le personnel de A ne lit ni n'écrit les lignes de B.
- Un personnel affecté aux deux écoles peut choisir A dans S1 et B dans S2 sans interférence.
- Un Parent lié à un enfant de A et un enfant de B ne voit que ces deux enfants et les données publiées autorisées, jamais d'autres élèves de A/B.

### Anti-usurpation
- Injecter un `session_id` appartenant à S2 dans le payload de S1 : aucun changement de contexte S2 ne doit se produire.
- Demander un rôle non attribué : refus.
- Demander un établissement sans affectation : refus.
- Falsifier un rôle ou un `etablissement_id` dans localStorage/URL/body : aucun effet sur les droits.
- Absence de contexte, session révoquée, compte inactif ou école suspendue : refus des actions correspondantes.

### Régression
- Connexion et renouvellement du jeton ;
- fermeture de session sur un seul appareil ;
- changement de mot de passe et révocation selon le comportement Auth retenu ;
- caches, notifications, routes directes et Outbox ;
- build, tests unitaires et tests d'intégration.

## 8. État de production observé au 29 décembre 2026

Le schéma Supabase connecté présente encore :
- `public.user_roles` avec `UNIQUE(user_id)`, un seul rôle global ;
- pas de table `public.roles_attribues` visible dans l'inventaire consulté ;
- une fonction `private.current_etablissement_id()` qui lit `user_roles` par utilisateur ;
- une fonction `private.has_role()` qui lit `user_roles` par utilisateur ;
- les policies SELECT `etablissements` et `user_roles` qui s'appuient sur ces helpers.

Le code TypeScript appelle déjà `roles_attribues` avec fallback vers le rôle unique historique, mais `obtenirContexte` et `chargerActeur` utilisent encore le rôle unique. Une recherche exacte dans `pg_proc` n'a trouvé aucune RPC `choisir_role_actif(uuid, app_role)` ou `choisir_role_actif(uuid, text)` dans les schémas `public` et `private`, alors que `src/lib/comptes.functions.ts` l'appelle. Il s'agit d'un écart code/base à corriger via Lovable avant l'activation du sélecteur.

## 9. Ordre obligatoire

1. Cartographier toutes les lectures/écritures de `user_roles`, `roles_attribues`, `choisir_role_actif`, `has_role` et `current_etablissement_id`.
2. Confirmer le schéma Auth, les paramètres de session, l'historique des migrations et les tables d'attribution via Lovable.
3. Concevoir le backfill des affectations historiques et les règles Parent multi-écoles.
4. Préparer le schéma et les fonctions via Lovable, conformément à `AGENTS.md`.
5. Implémenter les contrats du middleware et des fonctions serveur après disponibilité du nouveau schéma.
6. Tester en environnement isolé avec deux sessions et deux écoles.
7. Vérifier les advisors Supabase et les tests RLS/REST.
8. Présenter le diff, les résultats et les limites au responsable sécurité/produit avant toute migration de production.

**Interdiction :** ne pas appliquer de DDL en production, ne pas supprimer la contrainte `UNIQUE(user_id)` sans backfill et modèle d'affectation validés, ne pas accorder de permissions générales pour contourner une erreur RLS, ne pas utiliser le rôle historique comme fallback silencieux.
