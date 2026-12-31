-- Reconstructed source for the Lab-applied migration 20261231104919.
-- Observed effect in the live Lab schema: one non-terminal checkout intent per school.
-- The follow-up migration 20261231104933 contains the full server-side advisory-lock
-- and status checks; this index remains a database-level concurrency backstop.

create unique index if not exists ks3_checkout_intents_one_pending_per_school_idx
  on public.ks3_checkout_intents(school_id)
  where status in ('created','checkout_created');
