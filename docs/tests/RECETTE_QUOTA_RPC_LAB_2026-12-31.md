# Recette transactionnelle — RPC quota école et rôles Préfet/DA

Date : 31 décembre 2026  
Projet : Security Lab Free (`rwlauafxswyuxwortzeo`)  
Migration appliquée : `20261231101312_quota_rpc_school_admin_roles`

## Contrat appliqué

- `public.ks3_consume_quota` n'accepte désormais que `p_audience='school'`. Le chemin Parent est refusé.
- Le demandeur doit avoir un profil actif, un établissement actif et le rôle `dir` (Préfet) ou `admin` (Directeur administratif/DA) attribué pour ce même établissement.
- La consommation est agrégée par établissement ; un opérateur autorisé peut donc consommer l'enveloppe commune de l'école, même s'il n'est pas le payeur de l'abonnement.
- Si un abonnement actif existe, la ligne d'usage conserve le véritable `school_subscriber_user_id`. Le demandeur courant n'est utilisé comme titulaire que lorsqu'aucun abonnement n'existe.
- La fonction reste `SECURITY DEFINER`, avec `search_path = public, pg_temp` ; `EXECUTE` est accordé uniquement à `service_role`. Les rôles `anon` et `authenticated` n'ont pas le droit d'exécution direct.

## Test effectué

Un bloc SQL temporaire exécuté en transaction a vérifié :
1. Préfet actif : appel autorisé, `used=1`.
2. DA attribué officiellement via `roles_attribues` dans le Lab : appel autorisé pour le même établissement, compteur commun `used=2`.
3. Audience Parent : appel refusé par le contrat school-only.

Le test a utilisé les gardes de rôles prévus par le schéma ; aucun trigger, droit ou rôle n'a été contourné.

## Nettoyage

- Le test s'est terminé par `ROLLBACK`.
- Relecture après rollback : zéro définition de quota temporaire, zéro usage temporaire, aucun rôle DA résiduel.
- Les neuf plans catalogue demeurent présents ; aucun abonnement, mapping quota, transaction ou reçu webhook n'a été créé.

## Ce que ce test ne couvre pas

Ce test appelle directement la RPC depuis un bloc SQL transactionnel. Il ne constitue pas un test HTTP authentifié de l'Edge Function `quota-gate`. Le workflow GitHub E2E HTTP reste bloqué avant checkout par l'absence du secret `SUPABASE_SERVICE_ROLE_KEY` dans l'environnement `king-school-lab-e2e`. Ne pas demander au propriétaire de coller cette clé dans le chat.
