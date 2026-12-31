# Diagnostic — Supabase Preview `main`

Date de contrôle : 31 décembre 2026. Projet : `movysiygwvockkgxamof`.

## État observé

- La branche Supabase `main` est en `MIGRATIONS_FAILED`; le projet Preview associé apparaît `ACTIVE_HEALTHY`.
- L'historique de migrations réel en Production contient 13 versions.
- Le répertoire GitHub `main` contenait 12 fichiers : deux premiers fichiers avec des versions différentes de celles enregistrées en Production, quatre fichiers `20261213_...` dont le préfixe n'est pas un timestamp Supabase à 14 chiffres, et un fichier quotas gratuits/optimisation RLS récent absent.
- L'ancien fichier `20261213_phase4_saas_rpc.sql` est conservé hors du répertoire actif. La fonction `public.ks3_consume_quota(text,text,bigint,uuid,date,date)` n'est pas présente en Production ; les tables quota et abonnement sont, elles, présentes.

## Correctif proposé dans cette PR

Le répertoire actif `supabase/migrations/` est ramené aux 13 migrations dont les versions correspondent exactement à l'historique Production, avec les fichiers SQL canoniques validés précédemment. Un contrôle CI impose désormais le format `YYYYMMDDHHMMSS_nom.sql` et l'unicité des versions.

## Limite du diagnostic 500

Le statut `MIGRATIONS_FAILED` est confirmé, mais les logs du branchement Preview du 14 décembre ne sont pas exposés par les outils connectés et ne sont plus présents dans la fenêtre des logs Postgres consultable. Le message SQL exact à l'origine du statut doit être lu dans Supabase Dashboard > Branches > `main` > View logs. Le désalignement des versions et le format des fichiers constituent toutefois un défaut reproductible du flux Git actuel, corrigé par cette PR sans déploiement.
