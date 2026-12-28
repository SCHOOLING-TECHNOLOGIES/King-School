# Audit sécurité — lot 1

Date : 2026-12-28  
Dépôt audité : `SCHOOLING-TECHNOLOGIES/Kin-School`  
Clone local : `Documents/Projet EdTech/kin-school-app/KIN-SCHOOL`  
Branche : `main`  
Commit de base : `2172ac3` (`chore: connect Schoolink School to Supabase`)

## Périmètre et état du dépôt

Le dépôt contient de nombreux changements locaux déjà staged, unstaged et non suivis. Ils ont été préservés. Aucun commit, push, déploiement ni changement de base distante n’a été effectué.

Le clone `Documents/Codex/.../work/KIN-SCHOOL` est un ancien clone distinct dont le remote est `Schooling-Technologies/Schoolink-School`. Le dépôt examiné ici est celui dont le remote correspond à `Kin-School`.

## Résultats vérifiés

| Contrôle | Résultat |
|---|---|
| Tests présents (`bun run test`) | Réussi : 7 fichiers, 24 tests |
| Build (`bun run build`) | Réussi; avertissements TanStack sur `inputValidator()` déprécié et avertissement Vite sur `vite-tsconfig-paths` |
| Lint (`bun run lint`) | Échec : 3 750 erreurs et 14 avertissements; les diagnostics sont massivement des écarts Prettier, notamment des fins de ligne CRLF/LF. Pas de `--fix` lancé afin de préserver les changements en cours. |
| Écritures dans les composants | Aucune occurrence de mutation Supabase (`insert/update/upsert/delete`) trouvée dans `src/components`. Les mutations recensées sont dans des fonctions serveur. |
| Supabase distant | Non vérifié : ce contrôle nécessite l’accès authentifié au projet et à son schéma distant. La présence d’une migration locale ne prouve pas qu’elle a été appliquée. |

## Constat critique 1 — migration locale ne bloque pas les écritures directes

Le fichier `supabase/migrations/20261214134959_parent_read_scope_and_quota_privacy.sql` remplace des politiques `SELECT`. Il n’ajoute aucune révocation explicite de privilèges `INSERT`, `UPDATE` ou `DELETE` et aucune politique de refus d’écriture. Il ne démontre donc pas, à lui seul, que les rôles `anon` et `authenticated` ne peuvent pas écrire directement via l’API PostgREST.

Les migrations Drizzle initiales accordent généralement `SELECT` aux comptes `authenticated` et `ALL` à `service_role`. Il faut vérifier les privilèges réellement installés dans Supabase, les privilèges par défaut et les éventuelles migrations Lovable supplémentaires. La vérification doit être faite par table, pour les rôles `anon` et `authenticated`, sans retirer les droits du serveur.

Point distinct : `src/integrations/supabase/client.server.ts` crée un client avec la clé `SUPABASE_SERVICE_ROLE_KEY`, qui contourne RLS. C’est conforme au modèle serveur décrit dans `AGENTS.md`, mais chaque fonction serveur qui utilise ce client doit refaire l’authentification, l’autorisation métier et le contrôle d’établissement. RLS ne protège pas contre une erreur d’autorisation dans ces handlers.

## Constat critique 2 — accès parent trop fermé

La migration remplace les politiques de lecture de classes, matières, élèves, évaluations et notes par des expressions contenant `NOT has_role(auth.uid(), 'parent')`. Cela refuse la lecture à tous les parents, y compris pour leurs propres enfants.

Ce comportement est en tension avec le cahier des charges V2.0, qui prévoit une lecture seule des données publiées des enfants liés au parent, et avec la roadmap qui prévoit l’accès parent aux convocations et horaires de ses enfants. À l’inverse, `docs/LOVABLE_PHASE1_2_SCHEMA_REQUEST.md` demande de retirer Parent de plusieurs politiques de lecture. Il faut donc arbitrer ce conflit fonctionnel avant de figer la RLS. Pour les modules qui doivent rester accessibles au parent, limiter l’accès aux enfants liés et aux seules informations publiées; ne jamais ouvrir les données d’autres élèves ou établissements.

## Constat critique 3 — vérification de périmètre incomplète

Le cahier des charges V2.0 exige l’isolation stricte multi-établissement par `school_id`, des clés secrètes côté serveur, et un rôle institutionnel `minedu_admin` limité aux vues agrégées. Ces éléments ne sont pas établis par la migration de lot 1 observée : elle ne crée pas ce rôle ni ces vues. Le schéma et l’environnement Supabase distants restent à examiner avant de conclure sur leur présence.

## Contraintes du dépôt

`AGENTS.md` indique que Lovable gère la base et interdit de créer ou modifier manuellement `supabase/migrations/` ou `drizzle/`. Aucun fichier de migration n’a donc été édité dans cet audit. Les changements de schéma/RLS doivent être préparés et appliqués via Lovable, puis vérifiés sur Supabase.

## Actions requises côté Lovable/Supabase

1. Vérifier les privilèges de tables effectifs pour `anon` et `authenticated` et confirmer l’absence d’écriture directe; conserver les écritures serveur avec `service_role`.
2. Vérifier les politiques parent par jeton de test : autoriser les seules données publiées des enfants associés; refuser un enfant tiers et une autre école.
3. Vérifier que les fonctions `SECURITY DEFINER` ont un `search_path` sûr, des droits `EXECUTE` minimaux et ne révèlent pas de données nominatives au portail institutionnel.
4. Vérifier les politiques de toutes les tables métier, y compris finances, convocations, horaires, abonnements et quotas, par rôle et par établissement.
5. Vérifier que le rôle `minedu_admin` n’accède qu’à des vues agrégées autorisées et n’a pas de lecture nominative ou financière.
6. Exécuter des tests d’accès REST directs avec des comptes de test parent, enseignant, caisse, direction et administration, dans deux établissements distincts. Confirmer les refus par réponses HTTP et l’absence de lignes.
7. Après approbation de la politique cible, appliquer les changements par le flux Lovable; ne pas tester sur des données réelles.

## Conclusion du lot

Le code compile et les tests automatisés actuels passent. Le lot de sécurité n’est pas terminé : la migration présente est uniquement une tentative de resserrement de lectures, elle risque de casser le portail parent, et les privilèges directs et le schéma Supabase distant n’ont pas été vérifiés. L’étape suivante est de corriger la politique parent et de confirmer les privilèges en base via Lovable/Supabase avant de déclarer ce lot terminé.


## État d’avancement fonctionnel relevé dans la roadmap locale

La roadmap présente un prototype avancé, pas encore une application prête à exploiter avec des écoles réelles :

- **Fondations** : authentification téléphone/mot de passe et rôles présents. Les rôles cumulés par compte et les tests d’isolation inter-écoles restent à faire.
- **Élèves/classes** : écrans et opérations présents. La détection de doublons n’est pas atomique; photos et fichiers ne sont pas encore stockés dans un bucket privé. Vérification Supabase de développement manquante.
- **Notes/présences/discipline** : parcours métier présents et tests unitaires annoncés; tests d’intégration RLS, notifications et comptes réels restent à faire.
- **Quotas et hors-ligne** : politiques de quota et synchronisation idempotente à finaliser; ne pas activer de blocage quota tant que les plans ne sont pas configurés.
- **Dashboard/convocations/horaires** : code local présent; migrations et accès parent à vérifier sur une base isolée.
- **Abonnements** : la roadmap indique que le paiement est simulé et ne prouve pas l’activation réelle d’un abonnement. Le webhook local ne constitue pas à lui seul une validation end-to-end du prestataire.
- **Déploiement** : Vercel est explicitement hors périmètre courant; aucune validation de déploiement production n’a été faite.

Il existe aussi un écart produit à arbitrer : la roadmap marque les frais scolaires, soldes et reçus de minerval hors produit validé, alors que le cahier des charges V2.0 et les dossiers investisseurs décrivent des contributions numériques et des abonnements/pass parent. Les offres et les périmètres de données ne doivent pas être activés avant décision sur la source de vérité produit.

## Niveau de maturité estimé

**Prototype local avancé / pré-pilote.** Le build et les tests unitaires actuels sont encourageants. L’application n’est pas démontrée prête pour des données réelles : la vérification Supabase/RLS, les parcours multi-écoles, le stockage privé, l’activation de paiement réelle et les tests E2E restent des prérequis. Cette estimation se fonde sur le code et la roadmap locale; elle ne certifie pas le projet Supabase distant.
