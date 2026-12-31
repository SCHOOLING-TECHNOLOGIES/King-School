# Recette des privilèges non-CRUD — Security Lab

Date : 31 décembre 2026  
Projet : King School Security Lab (`rwlauafxswyuxwortzeo`) — forfait Free  
Portée : schéma `public` uniquement

## Changement appliqué au Lab

Migration Supabase Lab enregistrée : `20261231094956_revoke_non_dml_table_privileges`.

- `REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON ALL TABLES IN SCHEMA public FROM anon, authenticated, service_role`.
- Même retrait dans les privilèges par défaut du rôle `postgres` pour les futures tables du schéma public.
- Bloc `DO` de garde : la migration échoue si l'un de ces privilèges reste accessible à l'un des trois rôles sur une table, partitionnée, vue, vue matérialisée ou table étrangère publique.

## Vérification après migration

| Rôle | Tables avec TRUNCATE | REFERENCES | TRIGGER | MAINTAIN |
|---|---:|---:|---:|---:|
| anon | 0 | 0 | 0 | 0 |
| authenticated | 0 | 0 | 0 | 0 |
| service_role | 0 | 0 | 0 | 0 |

Les droits CRUD préexistants ont été conservés. Comptage des privilèges actuellement visibles dans le Lab :

| Rôle | SELECT | INSERT | UPDATE | DELETE |
|---|---:|---:|---:|---:|
| anon | 0 | 0 | 0 | 0 |
| authenticated | 29 | 3 | 3 | 0 |
| service_role | 30 | 30 | 30 | 28 |

Ces chiffres décrivent les privilèges SQL de table ; ils ne constituent pas à eux seuls un test fonctionnel des handlers. Les policies RLS continuent de contrôler les lignes.

## Portée Production — migration proposée, non appliquée

Le contrôle de Production montre des privilèges non-CRUD résiduels :
- plusieurs tables accordent encore TRUNCATE/REFERENCES/TRIGGER/MAINTAIN à `anon` et `authenticated` ;
- le rôle `service_role` possède également ces privilèges sur les tables publiques.

La même migration est donc ajoutée à la PR #8 sous `supabase/migrations/20261231094956_revoke_non_dml_table_privileges.sql`, mais **elle n'a pas été appliquée à Production**. Il faut une revue de la PR, la validation Supabase Preview et un Go/No-Go explicite avant toute exécution.

Les ACL par défaut du rôle géré `supabase_admin` restent inchangées et nécessitent une revue propriétaire/provider distincte.
