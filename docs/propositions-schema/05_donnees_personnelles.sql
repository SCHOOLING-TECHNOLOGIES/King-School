-- PROPOSITION : non appliquée à Supabase. Un compte autorisé à voir un élève pouvait lire toutes ses
-- colonnes en appelant l'API directement, y compris l'adresse, la date de naissance et le sexe que
-- l'application masque aux professeurs, à la caisse, à la discipline et à la surveillance.
-- Ces colonnes passent désormais uniquement par les fonctions serveur, qui vérifient le rôle.
revoke select on public.students from authenticated;
grant select (id, etablissement_id, classe_id, matricule, nom, postnom, prenom, archive, created_at, updated_at)
  on public.students to authenticated;
notify pgrst, 'reload schema';
