# Recette — inscriptions en ligne dans Supabase Security Lab

Date : 31 décembre 2026  
Projet cible : **King School Security Lab** (rwlauafxswyuxwortzeo)  
Migration appliquée : **20261230233257_inscriptions_online_secure_tenant**  
Périmètre : demandes publiques, consultation des résultats, limitation des tentatives et acceptation par le personnel autorisé.

## Résultat de migration

La migration dédiée crée :

- les colonnes établissements.inscriptions_ouvertes et resultats_en_ligne, désactivées par défaut ;
- demandes_inscription avec les champs réellement consommés par le formulaire et les handlers (details, photo_chemin, empreinte, statut, motif, acteur, dates et étudiant lié) ;
- acces_resultats, qui conserve uniquement l'empreinte SHA-256 du code personnel ;
- tentatives_publiques, utilisée exclusivement par le RPC de limitation ;
- compter_tentative et accepter_demande_inscription, avec SECURITY DEFINER, search_path=pg_catalog et exécution réservée à service_role.

Les trois tables ont RLS activée et aucune policy directe. anon et authenticated n'ont aucun droit direct. service_role reçoit seulement SELECT/INSERT/UPDATE sur les deux tables métier ; aucun droit direct sur tentatives_publiques. Aucun droit DELETE ou TRUNCATE n'est accordé sur ces tables.

La contrainte de chemin de photo impose le préfixe exact de l'établissement et rejette les chemins absolus, traversées, segments vides, antislashs et caractères non canoniques. Le lien vers un élève est une clé étrangère composite (student_id, etablissement_id).

## Tests SQL transactionnels exécutés

Les essais ont utilisé uniquement les écoles, comptes, classes et élèves synthétiques déjà présents dans le Lab. La transaction a été annulée (ROLLBACK).

| Test | Résultat |
|---|---|
| Dépôt d'une demande complète valide | Réussi |
| Acceptation par le Préfet de la bonne école | Réussi |
| Création de l'élève et du matricule | Réussi |
| Transfert de details et du chemin photo vers la fiche élève | Réussi |
| Création de l'empreinte dans acces_resultats | Réussi |
| Écriture du journal d'audit | Réussi |
| Acceptation par un acteur d'une autre école | Refusée |
| Acceptation avec une classe d'une autre école | Refusée |
| Acceptation par un compte inactif | Refusée |
| Acceptation dans une classe d'une autre année scolaire | Refusée |
| Chemins de photo malformés ou hors tenant | 8/8 rejetés |
| Rattachement à un élève d'un autre établissement | Refusé par la FK |
| Rate limit : 2 essais autorisés, 3e refusé | Réussi |

Contrôle après ROLLBACK : 0 demande, 0 accès aux résultats, 0 tentative et 0 classe temporaire de recette. Les fixtures historiques du Lab restent inchangées.

## Corrections du code applicatif liées à cette recette

Dans src/lib/inscriptions.functions.ts :

1. la reprise idempotente d'un envoi filtre désormais aussi sur etablissement_id ;
2. elevesInscrits applique le tenant aux recherches d'élèves et de classes ;
3. le nettoyage du chemin photo après refus est lui aussi filtré par établissement et statut ;
4. l'acceptation SQL vérifie que la classe appartient à l'école et à l'année de la demande.

## Limites restantes

- Les tests ci-dessus sont des tests SQL dans le Lab ; ils ne remplacent pas les appels HTTP réels des handlers TanStack avec une session utilisateur.
- L'E2E HTTP (dépôt public, suivi avec numéro + date de naissance, lecture par le personnel, refus, acceptation et résultats publiés) attend toujours un environnement Preview/staging relié au Lab. Vercel n'a pas été touché.
- Le projet Supabase de production n'a reçu aucune modification. Cette migration ne doit pas y être appliquée avant revue des migrations préalables, stratégie de sauvegarde et approbation de déploiement.

L'issue GitHub #7 reste ouverte jusqu'à la fin de l'E2E HTTP et de la revue du déploiement.

## Transfert du catalogue, dépôt et suivi vers Edge Function — 31 décembre 2026

- Le frontend `src/routes/inscription.tsx` consomme maintenant `inscriptions-public` pour les trois opérations publiques : liste des écoles (GET), dépôt (POST `action=submit`) et suivi (POST `action=follow`). Les handlers authentifiés de Direction restent provisoirement dans `src/lib/inscriptions.functions.ts`.
- Le contrat côté navigateur est validé par Zod strict : champs supplémentaires, champs sensibles et listes/niveaux incohérents sont refusés.
- La validation de soumission côté Edge vérifie le code, l'identifiant école, l'année/classe active, la date réelle et l'âge, les détails requis, les relations autorisées, les téléphones normalisés et le JPEG (type et taille).
- Le dépôt vérifie l'école active et ouverte, applique deux limites de fréquence, compare les doublons dans l'établissement, hache le code, téléverse la photo sous le préfixe de l'établissement et nettoie le stockage en cas d'échec.
- Le suivi exige le code secret et la date de naissance, limite les tentatives et ne renvoie qu'une fiche publique, sans champs internes. Le PDF public reste provisoirement `null` ; l'impression HTML demeure disponible dans l'interface.
- Supabase Lab : `inscriptions-public` ACTIVE v2, `verify_jwt=false` car seules les opérations explicitement définies sont publiques et leurs écritures sont contrôlées côté serveur. Le bundle v2 a été relu : entrypoint et helper partagé correspondent exactement aux fichiers GitHub.
- CI #312 : échec du smoke test POST car les journaux montrent que les requêtes de ce run ont été servies par le déploiement v1 (HTTP 405). Le run a précédé l'activation effective v2 ; il ne valide donc pas la nouvelle route POST. Il ne s'agit pas d'un échec des tests unitaires Deno (7/7 passés) ni du code source v2.
- Un nouveau run de vérification après activation v2 est requis. Il doit prouver le GET, la validation POST, les actions inconnues, le CORS et les tests applicatifs.
- L'E2E HTTP complet demeure bloqué par les secrets manquants de l'environnement GitHub `king-school-lab-e2e`. Aucun dépôt réel, upload photo ou suivi complet par navigateur n'est déclaré réussi pour cette tranche.

Le périmètre reste Lab uniquement. Aucun changement sur Supabase Production, aucun déploiement Vercel, aucune fusion de PR.

## Fonction Direction déplacée vers Edge — 31 décembre 2026

- Nouveau endpoint `supabase/functions/inscriptions-admin/index.ts` : actions `list`, `read`, `accept`, `refuse`, `services` et `create-results-code`.
- Nouvelle fonction partagée `supabase/functions/_shared/inscriptions-admin.ts` et 6 tests unitaires de rôles, actions, UUID, code de résultats et normalisation d'identité.
- Le client `src/lib/inscriptions-admin.ts` utilise `supabase.functions.invoke` et valide les réponses avec Zod strict.
- Le panneau `src/components/inscriptions/inscriptions-panel.tsx` n'importe plus les fonctions TanStack pour la liste, les lectures, le traitement des demandes, les réglages publics et les codes de résultats ; les classes et effectifs sont inclus dans la réponse Edge.
- Supabase Lab : `inscriptions-admin` ACTIVE v3, `verify_jwt=true`. Le JWT de passerelle est complété par vérification serveur de l'utilisateur, du profil actif, du rôle autorisé et de l'établissement actif. Les opérations sont toujours filtrées par établissement.
- Les chemins Storage photo sont vérifiés au format exact `<schoolId>/photos/<UUID>.jpg`. La mise à jour d'un refus est conditionnelle au statut `en_attente` et vérifie qu'une ligne a été modifiée ; cela évite le double refus concurrent.
- Les fichiers réellement déployés (entrypoint et helpers partagés) ont été relus depuis Supabase et comparés octet pour octet avec GitHub : correspondance confirmée.
- Domaine Vercel du projet vérifié dans Vercel : `king-school-frontend.vercel.app`. Le smoke teste maintenant son préflight CORS, localhost, le refus d'une origine étrangère et l'exigence JWT.
- CI run #339 : **SUCCESS** — 21 fichiers / 128 tests, Deno check, helpers de sécurité, smoke HTTP public et Direction, compilation et scan de 29 assets navigateur sans marqueur server-only.
- Le panneau Direction n'importe plus les anciens handlers inscriptions. Le fichier historique `src/lib/inscriptions.functions.ts` demeure encore dans le dépôt comme chemin de rollback, mais les écrans publics et Direction n'appellent plus ces handlers.
- Limites restantes : la fonction Edge renvoie encore `pdf: null` pour les vues publiques et Direction ; la fiche HTML imprimable reste disponible, mais la génération/rangement PDF côté serveur via `pdf-lib` et Storage n'est pas encore migrée. Le runner E2E navigateur complet est toujours bloqué avant lancement par les secrets manquants de l'environnement GitHub `king-school-lab-e2e`.

Le périmètre reste le Security Lab uniquement. Aucun changement Supabase Production, aucun déploiement Vercel, aucune fusion de PR.

## Consultation publique des résultats migrée vers Supabase Edge — 31 décembre 2026

- Le client `src/lib/resultats-public.ts` invoque désormais `resultats-public` ; la route `src/routes/resultat.tsx` n'importe plus le handler public TanStack.
- Edge Function `resultats-public` ACTIVE v1 dans le Security Lab, `verify_jwt=false` (consultation publique avec matricule + code personnel). La vérification du code haché, du matricule, de l'élève non archivé, de l'école active et du réglage `resultats_en_ligne` reste obligatoire côté Edge.
- Le calcul est porté dans `supabase/functions/_shared/resultats-public.ts` : moyennes pondérées, complétude de la classe, rangs seulement si toutes les notes requises sont présentes et toutes les évaluations validées, bilan annuel sur trois trimestres publiés.
- Le serveur calcule la classe entière pour déterminer le rang, mais renvoie uniquement la ligne de l'élève identifié. Les identifiants et résultats des camarades ne sont jamais exposés.
- La limitation `compter_tentative` est conservée (30 tentatives / 15 minutes par visiteur, empreinte IP).
- Le code déployé et le helper actif ont été comparés aux sources GitHub : correspondance exacte confirmée.
- Smoke HTTP `scripts/check-resultats-public-edge.mjs` : preflight local et domaine Vercel, refus GET, POST public avec saisie invalide traité comme refus métier, origine étrangère refusée.
- CI #355 : SUCCESS — 22 fichiers / 132 tests, Deno, smoke des trois endpoints (inscriptions public, Direction, résultats), build et scan de 29 assets navigateur sans marqueur server-only.
- CI #363 : SUCCESS après ajout de `[functions.resultats-public] verify_jwt=false` à `supabase/config.toml` et ajout du préflight du domaine `king-school-frontend.vercel.app` au smoke. Aucun déploiement Production.

## Limite actuelle du module résultats

Le panneau établissement `src/components/resultats/resultats-panel.tsx` utilise encore `useServerFn` et les handlers authentifiés de `src/lib/resultats.functions.ts` : calendrier, évaluations, saisie/validation des notes, publication des trimestres et consultation Parent. La seule consultation publique est migrée. Le module résultats n'est donc pas déclaré terminé et la cible Vercel frontend-only reste ouverte.
