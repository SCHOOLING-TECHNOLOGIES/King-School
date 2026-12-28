-- PROPOSITION : non appliquée à Supabase. Demandes d'inscription déposées sans compte et
-- consultation publique des résultats publiés. Chaque école ouvre elle-même les deux services.
alter table public.etablissements
  add column inscriptions_ouvertes boolean not null default false,
  add column resultats_en_ligne boolean not null default false;

create table public.demandes_inscription (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  annee_scolaire text not null,
  -- Empreinte du numéro de dossier : le numéro lui-même n'est connu que de la famille.
  empreinte text not null unique check (empreinte ~ '^[0-9a-f]{64}$'),
  identite text not null check (char_length(identite) between 4 and 260),
  niveau text not null check (char_length(btrim(niveau)) between 2 and 40),
  nom text not null check (char_length(btrim(nom)) between 2 and 80),
  postnom text not null default '' check (char_length(postnom) <= 80),
  prenom text not null check (char_length(btrim(prenom)) between 2 and 80),
  sexe text not null check (sexe in ('F','M')),
  date_naissance date not null,
  lieu_naissance text not null check (char_length(btrim(lieu_naissance)) between 2 and 80),
  adresse text not null check (char_length(btrim(adresse)) between 2 and 240),
  ecole_provenance text not null default '' check (char_length(ecole_provenance) <= 120),
  responsable_nom text not null check (char_length(btrim(responsable_nom)) between 2 and 120),
  responsable_lien text not null check (responsable_lien in ('Père','Mère','Tuteur ou tutrice')),
  responsable_telephone text not null check (responsable_telephone ~ '^\+[0-9]{8,15}$'),
  statut text not null default 'en_attente' check (statut in ('en_attente','acceptee','refusee')),
  motif_refus text not null default '' check (char_length(motif_refus) <= 240),
  student_id uuid,
  traite_par uuid references public.profiles(id) on delete set null,
  traite_le timestamptz,
  created_at timestamptz not null default now(),
  foreign key (student_id, etablissement_id) references public.students(id, etablissement_id) on delete set null (student_id),
  check (statut <> 'refusee' or btrim(motif_refus) <> '')
);
create index demandes_ecole_statut_idx on public.demandes_inscription(etablissement_id, statut, created_at desc);
create index demandes_eleve_idx on public.demandes_inscription(student_id);
-- Un seul dossier en attente par enfant et par école.
create unique index demandes_une_en_attente_idx on public.demandes_inscription(etablissement_id, identite, date_naissance)
  where statut = 'en_attente';

-- Code personnel donnant accès aux résultats publiés d'un seul élève. Seule l'empreinte est gardée.
create table public.acces_resultats (
  student_id uuid primary key references public.students(id) on delete cascade,
  empreinte text not null unique check (empreinte ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create table public.tentatives_publiques (
  cle text primary key check (char_length(cle) <= 120),
  debut timestamptz not null default now(),
  nombre integer not null default 1
);

-- Aucune lecture directe depuis un navigateur : tout passe par les fonctions serveur.
alter table public.demandes_inscription enable row level security;
alter table public.acces_resultats enable row level security;
alter table public.tentatives_publiques enable row level security;
revoke all on public.demandes_inscription, public.acces_resultats, public.tentatives_publiques from public, anon, authenticated;
grant all on public.demandes_inscription, public.acces_resultats, public.tentatives_publiques to service_role;

-- Vrai tant que la limite n'est pas dépassée dans la fenêtre en cours.
create or replace function public.compter_tentative(_cle text, _max integer, _minutes integer)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
declare v_nombre integer;
begin
  delete from public.tentatives_publiques where debut < now() - interval '2 days';
  insert into public.tentatives_publiques as t (cle) values (_cle)
  on conflict (cle) do update set
    nombre = case when t.debut < now() - make_interval(mins => _minutes) then 1 else t.nombre + 1 end,
    debut  = case when t.debut < now() - make_interval(mins => _minutes) then now() else t.debut end
  returning nombre into v_nombre;
  return v_nombre <= _max;
end $$;

-- Élève, matricule, accès aux résultats, état du dossier et journal : tout ou rien.
create or replace function public.accepter_demande_inscription(_demande_id uuid, _classe_id uuid, _acteur_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare d public.demandes_inscription; v_matricule text; v_eleve uuid; v_nom text;
begin
  select p.nom into v_nom from public.profiles p
    join public.user_roles r on r.user_id = p.id
    join public.demandes_inscription x on x.id = _demande_id and x.etablissement_id = r.etablissement_id
    where p.id = _acteur_id and p.actif and r.role in ('dir','direction','admin');
  if v_nom is null then raise exception 'INSCRIPTION: Action non autorisée.'; end if;
  select * into d from public.demandes_inscription where id = _demande_id for update;
  if d.statut <> 'en_attente' then raise exception 'INSCRIPTION: Cette demande a déjà été traitée.'; end if;
  perform 1 from public.classes where id = _classe_id and etablissement_id = d.etablissement_id and not archivee;
  if not found then raise exception 'INSCRIPTION: Choisissez une classe active de votre école.'; end if;
  v_matricule := public.prochain_matricule(d.etablissement_id);
  insert into public.students(etablissement_id, classe_id, matricule, nom, postnom, prenom, date_naissance, sexe, adresse)
    values (d.etablissement_id, _classe_id, v_matricule, d.nom, d.postnom, d.prenom, d.date_naissance, d.sexe, d.adresse)
    returning id into v_eleve;
  insert into public.acces_resultats(student_id, empreinte) values (v_eleve, d.empreinte);
  update public.demandes_inscription set statut = 'acceptee', student_id = v_eleve, traite_par = _acteur_id, traite_le = now()
    where id = d.id;
  insert into public.journal(etablissement_id, auteur_id, auteur_nom, action, cible, apres)
    values (d.etablissement_id, _acteur_id, v_nom, 'Inscription en ligne acceptée', d.nom || ' ' || d.prenom || ' · ' || v_matricule,
      jsonb_build_object('demande', d.id, 'eleve', v_eleve, 'matricule', v_matricule, 'classe', _classe_id));
  return jsonb_build_object('eleveId', v_eleve, 'matricule', v_matricule);
end $$;

revoke all on function public.compter_tentative(text, integer, integer) from public, anon, authenticated;
revoke all on function public.accepter_demande_inscription(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.compter_tentative(text, integer, integer) to service_role;
grant execute on function public.accepter_demande_inscription(uuid, uuid, uuid) to service_role;
notify pgrst, 'reload schema';
