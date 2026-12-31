# Recette — statistiques anonymisées du Ministère (Security Lab)

Date : 31 décembre 2026  
Projet : King School Security Lab (`rwlauafxswyuxwortzeo`) — Free  
Source : branche `security/fixes-nonintegrations-2026-12-29`

## Déploiement

- Fonction : `ministere-statistiques`, version 3, état `ACTIVE`.
- Vérification JWT de la passerelle Supabase : activée (`verify_jwt=true`).
- Bundle SHA-256 : `0954449d405c629b5feb2c020c8d4c2bc25866320c4927c05e2a2cbd5d2a3d4b`.
- Source servie : `supabase/functions/ministere-statistiques/index.ts` et `supabase/functions/_shared/ministere.ts`.
- Comparaison du contenu servi au dépôt GitHub : les deux fichiers correspondent exactement.
- Déploiement limité au Security Lab. Aucune fonction ni migration n'a été poussée en Production.

## Contrôles SQL exécutés

- La RPC `public.statistiques_ministere()` est `SECURITY DEFINER`.
- `anon` : EXECUTE refusé.
- `authenticated` : EXECUTE refusé.
- `service_role` : EXECUTE autorisé.
- Le payload est un objet JSON et contient les clés obligatoires.
- Les compteurs globaux sont soit masqués (`null`), soit égaux ou supérieurs au seuil 5.
- Les groupes Ville sont des tableaux et aucun groupe n'est renvoyé sous cinq écoles ou cinq élèves.
- Les groupes Niveau sont des tableaux et aucun groupe n'est renvoyé sous cinq élèves.
- Tous les contrôles de structure et de seuil exécutés ont renvoyé `true`.

Les valeurs agrégées elles-mêmes ne sont pas consignées ici.

## Protection d'accès et activation

L'Edge Function exige :

1. Un JWT Supabase valide.
2. Un profil actif et un rôle `minedu_admin` unique dans `user_roles`, sans établissement.
3. La même attribution dans `roles_attribues`.
4. `KS_MINISTRY_STATS_ENABLED=true`.
5. `KS_MINISTRY_STATS_POLICY_APPROVED=true`.

Un verrou source `MINISTERE_STATS_RELEASE_APPROVED=false` interdit l'accès même si les deux flags d'environnement étaient préexistants ou mis par erreur à `true`. Les deux flags restent des conditions supplémentaires lorsque la constante pourra être modifiée via un commit revu après approbation officielle. Aucun compte réel Ministère, origine publique ou secret d'activation n'a été créé/configuré. Le connecteur ne permet pas de lire le magasin de secrets Edge Functions.

## Limites restantes

- L'appel HTTP avec JWT d'un compte Ministère synthétique n'a pas été exécuté ; le connecteur disponible permet de déployer et relire le code, mais ne fournit pas d'action d'invocation HTTP de cette fonction.
- L'approbation officielle du périmètre des statistiques et du seuil 5 reste à obtenir avant activation.
- Définir `KS_ALLOWED_ORIGINS` après stabilisation du domaine front-only.
- La Production reste inchangée.


## Verrou source fail-closed (mise à jour)

- `ministereStatsReleaseAllowed()` renvoie toujours `false` tant que `MINISTERE_STATS_RELEASE_APPROVED=false`.
- Test Deno ajouté : même les deux variables d'environnement `"true"` ne permettent pas l'exposition.
- Ce verrou source ne peut être levé que par une modification revue après approbation officielle MINEDU. La fonction Lab doit être redéployée après cette modification.
