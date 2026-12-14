-- Phase 5 : frais attendus, paiements manuels USD/CDF et reçus.
-- Les écritures sont exécutées par des fonctions serveur; l'accès direct est en lecture seule.

create table public.ajustements_frais (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  student_id uuid not null,
  annee_scolaire text not null check (char_length(annee_scolaire) between 4 and 20),
  montant_usd numeric(12,2) not null check (montant_usd >= 0),
  motif text not null check (char_length(btrim(motif)) between 3 and 500),
  auteur_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete cascade,
  unique (student_id, annee_scolaire)
);
create trigger ajustements_frais_set_updated_at before update on public.ajustements_frais
  for each row execute function public.set_updated_at();
create index ajustements_frais_ecole_annee_idx on public.ajustements_frais(etablissement_id, annee_scolaire);

create table public.compteurs_paiements (
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  annee smallint not null,
  dernier_numero integer not null default 0 check (dernier_numero >= 0),
  primary key (etablissement_id, annee)
);
revoke all on public.compteurs_paiements from public, anon, authenticated;
grant all on public.compteurs_paiements to service_role;

create table public.paiements (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  student_id uuid not null,
  annee_scolaire text not null check (char_length(annee_scolaire) between 4 and 20),
  numero_recu text not null,
  montant numeric(12,2) not null check (montant > 0),
  devise text not null check (devise in ('USD','CDF')),
  taux_applique numeric(12,2),
  taux_date date,
  montant_usd numeric(12,2) not null check (montant_usd > 0),
  mode text not null check (mode in ('especes','mobile_money','banque','cheque','autre')),
  reference text not null default '' check (char_length(reference) <= 100),
  date_paiement date not null,
  motif text not null check (char_length(btrim(motif)) between 3 and 240),
  auteur_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete restrict,
  unique (etablissement_id, numero_recu),
  check (
    (devise = 'USD' and taux_applique is null and taux_date is null and montant_usd = montant)
    or (devise = 'CDF' and taux_applique > 0 and taux_date is not null)
  )
);
create index paiements_eleve_annee_date_idx on public.paiements(student_id, annee_scolaire, date_paiement desc);
create index paiements_ecole_date_idx on public.paiements(etablissement_id, date_paiement desc);

create or replace function public.peut_voir_frais(_eleve_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.students s
    join public.user_roles ur on ur.etablissement_id = s.etablissement_id and ur.user_id = auth.uid()
    join public.profiles p on p.id = ur.user_id
    join public.etablissements e on e.id = s.etablissement_id
    where s.id = _eleve_id and p.actif and e.actif and (
      ur.role in ('dir','direction','caisse')
      or (ur.role = 'parent' and exists (
        select 1 from public.student_parents sp
        where sp.student_id = s.id and sp.parent_user_id = auth.uid()
      ))
    )
  )
$$;
revoke execute on function public.peut_voir_frais(uuid) from public, anon;
grant execute on function public.peut_voir_frais(uuid) to authenticated, service_role;

grant select on public.ajustements_frais, public.paiements to authenticated;
grant all on public.ajustements_frais, public.paiements to service_role;
alter table public.ajustements_frais enable row level security;
alter table public.paiements enable row level security;
create policy ajustements_frais_lire_autorises on public.ajustements_frais
  for select to authenticated using (public.peut_voir_frais(student_id));
create policy paiements_lire_autorises on public.paiements
  for select to authenticated using (public.peut_voir_frais(student_id));

-- Le Préfet modifie le taux courant. Les paiements CDF en gardent un instantané.
create or replace function public.definir_taux_usd_cdf(
  _acteur_id uuid, _etablissement_id uuid, _nouveau_taux numeric
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_nom text;
  v_ancien numeric(12,2);
begin
  if _nouveau_taux <= 0 then raise exception 'FINANCE: Le taux doit être supérieur à zéro.'; end if;
  if _nouveau_taux <> round(_nouveau_taux, 2) then raise exception 'FINANCE: Le taux doit comporter au maximum deux décimales.'; end if;
  select p.nom into v_nom
  from public.user_roles ur join public.profiles p on p.id = ur.user_id
  join public.etablissements e on e.id = ur.etablissement_id
  where ur.user_id = _acteur_id and ur.role = 'dir' and ur.etablissement_id = _etablissement_id
    and p.actif and e.actif;
  if v_nom is null then raise exception 'FINANCE: Seul le Préfet actif de cette école peut modifier le taux.'; end if;
  select taux_usd_cdf into v_ancien from public.etablissements
    where id = _etablissement_id and actif for update;
  if not found then raise exception 'FINANCE: École introuvable ou inactive.'; end if;
  update public.etablissements set taux_usd_cdf = _nouveau_taux, taux_date = current_date where id = _etablissement_id;
  insert into public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, avant, apres)
  values (_etablissement_id, _acteur_id, v_nom, 'Taux USD/CDF modifié', 'taux scolaire',
    jsonb_build_object('taux', v_ancien), jsonb_build_object('taux', _nouveau_taux, 'date', current_date));
end;
$$;
revoke execute on function public.definir_taux_usd_cdf(uuid, uuid, numeric) from public, anon, authenticated;
grant execute on function public.definir_taux_usd_cdf(uuid, uuid, numeric) to service_role;

-- L'ajustement annuel remplace le tarif hérité de la classe; NULL le rétablit.
create or replace function public.definir_ajustement_frais(
  _acteur_id uuid, _eleve_id uuid, _montant_usd numeric, _motif text default ''
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_nom text;
  v_ecole uuid;
  v_annee text;
  v_ancien numeric(12,2);
  v_paye numeric(12,2);
begin
  select p.nom into v_nom from public.user_roles ur
  join public.profiles p on p.id = ur.user_id join public.etablissements e on e.id = ur.etablissement_id
  join public.students s on s.etablissement_id = ur.etablissement_id and s.id = _eleve_id
  where ur.user_id = _acteur_id and ur.role = 'dir' and p.actif and e.actif;
  if v_nom is null then raise exception 'FINANCE: Seul le Préfet actif peut ajuster les frais.'; end if;
  select s.etablissement_id, c.annee_scolaire into v_ecole, v_annee
  from public.students s join public.classes c on c.id = s.classe_id and c.etablissement_id = s.etablissement_id
  where s.id = _eleve_id for update of s;
  if v_ecole is null or v_annee is null then raise exception 'FINANCE: Élève sans classe active.'; end if;
  if _montant_usd is not null and (_montant_usd < 0 or char_length(btrim(_motif)) < 3) then
    raise exception 'FINANCE: Saisissez un montant nul ou positif et un motif d’au moins 3 caractères.';
  end if;
  if _montant_usd is not null and _montant_usd <> round(_montant_usd, 2) then
    raise exception 'FINANCE: Le montant doit comporter au maximum deux décimales.';
  end if;
  select montant_usd into v_ancien from public.ajustements_frais
    where student_id = _eleve_id and annee_scolaire = v_annee;
  if _montant_usd is not null then
    select coalesce(sum(montant_usd), 0) into v_paye from public.paiements
      where student_id = _eleve_id and annee_scolaire = v_annee;
    if _montant_usd < v_paye then raise exception 'FINANCE: Les frais ne peuvent pas être inférieurs aux paiements déjà reçus.'; end if;
  end if;
  if _montant_usd is null then
    delete from public.ajustements_frais where student_id = _eleve_id and annee_scolaire = v_annee;
  else
    insert into public.ajustements_frais(etablissement_id, student_id, annee_scolaire, montant_usd, motif, auteur_id)
    values (v_ecole, _eleve_id, v_annee, _montant_usd, btrim(_motif), _acteur_id)
    on conflict (student_id, annee_scolaire) do update
      set montant_usd = excluded.montant_usd, motif = excluded.motif, auteur_id = excluded.auteur_id;
  end if;
  insert into public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, avant, apres)
  values (v_ecole, _acteur_id, v_nom, 'Frais scolaires ajustés', _eleve_id::text,
    jsonb_build_object('annee', v_annee, 'montantUsd', v_ancien),
    jsonb_build_object('annee', v_annee, 'montantUsd', _montant_usd, 'motif', _motif));
end;
$$;
revoke execute on function public.definir_ajustement_frais(uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.definir_ajustement_frais(uuid, uuid, numeric, text) to service_role;

-- L'opération verrouille l'élève, recalcule le solde et refuse les paiements excédentaires atomiquement.
create or replace function public.enregistrer_paiement(
  _acteur_id uuid, _eleve_id uuid, _montant numeric, _devise text,
  _mode text, _reference text, _date date, _motif text
) returns public.paiements language plpgsql security definer set search_path = public as $$
declare
  v_nom text;
  v_ecole uuid;
  v_annee text;
  v_classe uuid;
  v_due numeric(12,2);
  v_regle numeric(12,2);
  v_taux numeric(12,2);
  v_taux_date date;
  v_usd numeric(12,2);
  v_paye numeric(12,2);
  v_restant numeric(12,2);
  v_numero integer;
  v_recu text;
  v_paiement public.paiements;
begin
  select p.nom into v_nom from public.user_roles ur
  join public.profiles p on p.id = ur.user_id join public.etablissements e on e.id = ur.etablissement_id
  where ur.user_id = _acteur_id and ur.role in ('dir','caisse') and p.actif and e.actif
    and exists (select 1 from public.students s where s.id = _eleve_id and s.etablissement_id = ur.etablissement_id);
  if v_nom is null then raise exception 'FINANCE: Action réservée à la Caisse ou au Préfet de l’école.'; end if;
  if _montant <= 0 or _devise not in ('USD','CDF') or _mode not in ('especes','mobile_money','banque','cheque','autre') then
    raise exception 'FINANCE: Vérifiez le montant, la devise et le mode de paiement.';
  end if;
  if _montant <> round(_montant, 2) then raise exception 'FINANCE: Le paiement doit comporter au maximum deux décimales.'; end if;
  if _date > current_date then raise exception 'FINANCE: La date du paiement ne peut pas être dans le futur.'; end if;
  if char_length(btrim(_motif)) < 3 or char_length(_reference) > 100 then raise exception 'FINANCE: Saisissez un motif et une référence valides.'; end if;

  select s.etablissement_id, s.classe_id, c.annee_scolaire, c.frais_usd
    into v_ecole, v_classe, v_annee, v_regle
  from public.students s join public.classes c on c.id = s.classe_id and c.etablissement_id = s.etablissement_id
  where s.id = _eleve_id for update of s;
  if v_ecole is null or v_classe is null then raise exception 'FINANCE: Cet élève n’a pas de classe facturable.'; end if;
  select coalesce((select af.montant_usd from public.ajustements_frais af
    where af.student_id = _eleve_id and af.annee_scolaire = v_annee), v_regle) into v_due;
  select coalesce(sum(montant_usd), 0) into v_paye from public.paiements
    where student_id = _eleve_id and annee_scolaire = v_annee;
  v_restant := round(v_due - v_paye, 2);
  if v_restant <= 0 then raise exception 'FINANCE: Aucun solde restant pour cet élève.'; end if;

  if _devise = 'USD' then
    v_usd := _montant; v_taux := null; v_taux_date := null;
  else
    select taux_usd_cdf, taux_date into v_taux, v_taux_date
      from public.etablissements where id = v_ecole;
    if v_taux is null or v_taux <= 0 then raise exception 'FINANCE: Le taux USD/CDF de l’école n’est pas configuré.'; end if;
    v_usd := round(_montant / v_taux, 2);
    if v_usd <= 0 then raise exception 'FINANCE: Le montant CDF est trop faible après conversion.'; end if;
  end if;
  if v_usd > v_restant then raise exception 'FINANCE: Le paiement dépasse le solde restant de % USD.', to_char(v_restant, 'FM999999990.00'); end if;

  insert into public.compteurs_paiements(etablissement_id, annee, dernier_numero)
    values (v_ecole, extract(year from _date)::smallint, 1)
    on conflict (etablissement_id, annee) do update set dernier_numero = compteurs_paiements.dernier_numero + 1
    returning dernier_numero into v_numero;
  v_recu := 'SC-' || to_char(_date, 'YY') || '-' || lpad(v_numero::text, 6, '0');
  insert into public.paiements(etablissement_id, student_id, annee_scolaire, numero_recu, montant, devise,
      taux_applique, taux_date, montant_usd, mode, reference, date_paiement, motif, auteur_id)
    values (v_ecole, _eleve_id, v_annee, v_recu, _montant, _devise, v_taux, v_taux_date, v_usd,
      _mode, btrim(_reference), _date, btrim(_motif), _acteur_id)
    returning * into v_paiement;
  insert into public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, apres)
    values (v_ecole, _acteur_id, v_nom, 'Paiement scolaire enregistré', _eleve_id::text,
      jsonb_build_object('paiementId', v_paiement.id, 'recu', v_recu, 'montant', _montant,
        'devise', _devise, 'montantUsd', v_usd, 'taux', v_taux, 'mode', _mode));
  return v_paiement;
end;
$$;
revoke execute on function public.enregistrer_paiement(uuid, uuid, numeric, text, text, text, date, text) from public, anon, authenticated;
grant execute on function public.enregistrer_paiement(uuid, uuid, numeric, text, text, text, date, text) to service_role;
