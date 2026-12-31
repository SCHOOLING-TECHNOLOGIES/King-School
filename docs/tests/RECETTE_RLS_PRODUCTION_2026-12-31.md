# Recette — consolidation RLS Production

Date : 31 décembre 2026  
Projet : `movysiygwvockkgxamof`  
Migration appliquée : `20261231001813_consolidate_tenant_select_policies`

## Résultat

- Les 10 avertissements Supabase Advisor `multiple_permissive_policies` sur les policies SELECT ont disparu après application.
- Les dix tables disposent désormais d'une policy SELECT consolidée chacune.
- Les policies INSERT, UPDATE et DELETE restent séparées avec les contrôles d'établissement et de rôle prévus.
- Les privilèges de table des rôles `authenticated` ont été comparés avant/après : aucun changement de GRANT.
- Les migrations Production sont maintenant 14, avec la nouvelle version `20261231001813`.
- Aucun seed, écriture de recette ou changement métier n'a été réalisé dans Production.

## Validation préalable dans Security Lab

La migration candidate équivalente avait été appliquée dans le Lab et vérifiée avec les 14 identités synthétiques. Tests transactionnels avec rollback : écritures autorisées par rôle Préfet de l'école A, rejet des écritures inter-écoles, refus d'écriture Parent et compte inactif, et contrôle des chemins Storage. Les grants utilisés pour isoler les policies lors des tests ont été placés dans la transaction et annulés par rollback.

## Limites

La validation des endpoints HTTP TanStack Start n'est pas encore exécutée : le serveur exige le secret `SUPABASE_SERVICE_ROLE_KEY`, qui doit être fourni au runner par un GitHub Environment protégé. Ne jamais remplacer cette clé par une clé publique ni la stocker dans une variable `VITE_*`.

Production n'a reçu que cette migration RLS. Les migrations inscriptions et Storage spécifiques au Lab restent non appliquées.
