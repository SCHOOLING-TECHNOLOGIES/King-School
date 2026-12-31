-- Reconstructed from the Lab ledger entry 20261231104919.
-- Effects observed on the live Lab database: expiry default and one pending
-- checkout intent per school. The next migration versions the server-side RPCs.

begin;
alter table public.ks3_checkout_intents
  alter column expires_at set default (now() + interval '60 minutes');

create unique index if not exists ks3_checkout_intents_one_pending_per_school_idx
  on public.ks3_checkout_intents(school_id)
  where status in ('created','checkout_created');

create unique index if not exists ks3_subscriptions_one_active_per_school_idx
  on public.ks3_subscriptions(school_id)
  where status='active';
commit;
