# Audit local Kin School — 13 décembre 2026

## Résultat

Les suites locales passent avec 32 contrôles : 19 sur le pilote autonome et 13 sur les migrations discipline adaptées au schéma français du projet réel. La syntaxe JavaScript des deux écrans est valide. Les migrations live ont aussi été appliquées et vérifiées dans Supabase.

## Contrôles effectués

- Isolation des notes et bulletins entre les comptes Parents, avec brouillons cachés.
- Enseignant limité aux classes et matières affectées; impossibilité de publier une sanction.
- Coefficient figé à l’enregistrement de la note; moyenne pondérée vérifiée.
- Appel limité à la classe affectée.
- Signalement disciplinaire interne, puis traçabilité et clôture par le Directeur de Discipline.
- Notification parent obligatoire lorsque la mesure l’exige.
- Parent limité aux sanctions publiées concernant son enfant; aucun accès au signalement interne.
- Total des retraits plafonné au capital annuel; affichage des points restants et de l’alerte.
- Seuil d’alerte déclenché également par le nombre de signalements validés sur l’année.

## Corrections issues de l’audit

- La décision disciplinaire est séparée du signalement et aucun signalement ne retire de points.
- Les intervalles configurables actifs ne peuvent se chevaucher ni dépasser le capital.
- Les retraits annuels ne peuvent dépasser les points disponibles, avec verrouillage de l’élève pendant la vérification concurrente.
- Une mesure exigeant un avis parent reste visible au parent, y compris après modification de sa visibilité.
- Les paramètres, mentions et mesures se configurent par établissement; aucune sanction n’est choisie automatiquement.

## Limites de cette validation

PGlite simule `auth.uid()` pour les tests de scénarios; ce n’est pas un test complet de PostgREST avec les comptes réels. Dans Supabase, les migrations ont créé `discipline_settings`, `discipline_bands`, `discipline_measures` et `discipline_decisions`, avec RLS activé; les paramètres ont été semés pour l’école existante (capital 100, 5 mentions et 6 mesures). Aucune décision ni donnée d’élève n’a été ajoutée. L’interface `application/discipline-live.html` n’a pas encore été essayée avec un compte rôle réel, car aucun rôle n’est enregistré dans `user_roles`.

Le linter Supabase ne signale aucun problème critique. Il laisse 7 avertissements sur des fonctions `SECURITY DEFINER` déjà présentes avant ces migrations (helpers utilisés par les politiques existantes); l’endpoint privilégié ajouté temporairement pour publier a été retiré et remplacé par un droit de mise à jour de colonne restreint par RLS.
