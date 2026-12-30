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
