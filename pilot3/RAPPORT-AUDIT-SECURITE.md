# Audit local Kin School — 13 décembre 2026

## Résultat

La suite locale passe avec 19 contrôles. La syntaxe JavaScript de l’application est valide et `base-de-donnees/installation.sql` s’exécute intégralement dans PGlite, un moteur PostgreSQL local en WebAssembly.

## Contrôles effectués

- Isolation des notes et bulletins entre les comptes Parents, avec brouillons cachés.
- Enseignant limité aux classes et matières affectées; impossibilité de publier une sanction.
- Coefficient figé à l’enregistrement de la note; moyenne pondérée vérifiée.
- Appel limité à la classe affectée.
- Signalement disciplinaire interne, puis traçabilité et clôture par le Directeur de Discipline.
- Notification parent obligatoire lorsque la mesure l’exige.
- Parent limité aux sanctions publiées concernant son enfant; aucun accès au signalement interne.
- Total des retraits plafonné au capital annuel; affichage des points restants et de l’alerte.

## Corrections issues de l’audit

- La décision disciplinaire est séparée du signalement et aucun signalement ne retire de points.
- Les intervalles configurables actifs ne peuvent se chevaucher ni dépasser le capital.
- Les retraits annuels ne peuvent dépasser les points disponibles, avec verrouillage de l’élève pendant la vérification concurrente.
- Une mesure exigeant un avis parent reste visible au parent, y compris après modification de sa visibilité.
- Les paramètres, mentions et mesures se configurent par établissement; aucune sanction n’est choisie automatiquement.

## Limites de cette validation

PGlite exécute PostgreSQL avec `auth.uid()` simulé; ce n’est ni le projet Supabase réel ni un test complet de l’API PostgREST. Aucune migration n’a été appliquée au projet Supabase privé. L’installation actuelle est prévue pour une base de test vide. Le dépôt GitHub existant contient déjà un schéma applicatif distinct; il faut produire une migration additive isolée et la comparer au schéma réel avant synchronisation.
