# Phase 4 — état au 13 décembre 2026

## Réalisé et déployé sur Supabase

- Abonnements SaaS, définitions de quotas, consommations et reçus Flex Mobile sont modélisés dans le schéma Phase 4.
- Le titulaire d’un abonnement établissement est le Préfet uniquement.
- La facturation SaaS est trimestrielle (période de trois mois).
- L’historique SaaS d’un parent est limité à son propre compte; tous les enfants liés à ce compte relèvent du même historique.
- La migration `phase4_quota_atomic_enforcement` ajoute l’association des quotas aux plans et la consommation atomique avec verrou transactionnel.
- La fonction RPC `ks3_consume_quota` ne peut être appelée que par `service_role`; l’exécution est refusée à `anon` et `authenticated`.
- Les tables de quotas vérifiées ont RLS activé.
- L’Edge Function `quota-gate` est active avec validation JWT. Elle vérifie le compte et son rôle côté serveur avant de demander la consommation du quota.

## Ce qui a été vérifié

- Supabase confirme les migrations jusqu’à `20261213215153 / phase4_quota_atomic_enforcement`.
- `quota-gate` est active (version 1, `verify_jwt=true`).
- Les privilèges RPC sont: authenticated=false, anon=false, service_role=true.
- Le linter signale sept fonctions SECURITY DEFINER plus anciennes de l’application. La nouvelle fonction quota n’est pas dans cette liste.
- Aucun compte réel de parent ou d’établissement n’étant configuré pour ce test, le parcours avec utilisateurs connectés et les quotas en bout en bout restent à valider.

## Reste à faire en phase 4

1. Connecter l’interface de l’application à `quota-gate` et construire les écrans d’abonnement et l’historique parent.
2. Définir les montants et plafonds de quotas avec le produit avant insertion de valeurs. Aucun prix ni quota n’est inventé.
3. Finaliser la gestion et l’invitation des comptes par rôle, avec RLS strict.
4. Construire l’espace Ministère en lecture seule avec agrégats anonymisés.
5. Construire Kin Assistant avec contexte filtré par rôle et accès.
6. Intégrer l’API réelle Flex Mobile après réception de sa documentation et des identifiants marchands. Le mode actuel ne doit pas être présenté comme un encaissement réel.
7. Ajouter et tester les origines Vercel autorisées dans `KS_ALLOWED_ORIGINS` lorsque le domaine définitif est connu, puis tester les parcours avec des comptes dédiés.

## Vercel — état observé

Le projet Vercel `schoolink-school-fcac03c589b2f9313ca16f7201b5042966ed889a` a un déploiement de production `READY` et deux domaines `.vercel.app`. L’accès SSO est activé. Aucune variable d’environnement n’est configurée. Les détails du projet retournés ne montrent pas de liaison Git automatique.

Vercel héberge le code et les fonctions web; Supabase reste la base et l’authentification. Les variables Supabase devront être ajoutées dans les paramètres du projet Vercel: URL et clé publishable pour le client, secrets uniquement dans l’environnement serveur. Ne jamais mettre `service_role` dans le navigateur ni dans Git. Sans liaison Git, les mises à jour du dépôt ne se déploient pas automatiquement.

## Sauvegarde avant cette continuation

Le ZIP fourni avant l’ajout de l’application quotas est un instantané du commit `fcac03c589b2f9313ca16f7201b5042966ed889a`. Pour obtenir la version courante du dépôt privé, télécharger l’archive `main` depuis GitHub après synchronisation. Les archives de code ne contiennent ni les données Supabase ni les secrets.
