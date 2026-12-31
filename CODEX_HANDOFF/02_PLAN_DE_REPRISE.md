# Plan de reprise Codex

## Étape 0 — état réel et sécurité (aucune écriture)

- Vérifier le HEAD local et les deux PR sur GitHub.
- Lire les workflows et leurs logs, en particulier le run #305.
- Inspecter les fichiers de la tranche inscriptions et le diff de la PR #6.
- Vérifier les noms et signatures réels des tables/colonnes utilisés par la fonction Edge.
- Vérifier les variables attendues dans la fonction et la configuration CORS sans afficher leurs valeurs secrètes.
- Comparer le code de l'archive avec le HEAD GitHub avant toute modification.
- Vérifier l'état courant du Lab en lecture seule ; ne pas toucher Production.

Livrable : rapport factuel indiquant PASS / FAIL / NON VÉRIFIÉ, avec les preuves et les chemins de fichiers.

## Étape 1 — sécuriser et valider inscriptions-public

- Vérifier que la requête PostgREST utilise les bons noms de colonnes et les bons filtres par rapport aux migrations SQL réelles.
- Vérifier la construction des en-têtes Supabase secrets et la compatibilité avec les secrets configurés dans Edge Functions.
- Examiner CORS : origine nulle, préflight, origine autorisée, origine refusée ; aucun wildcard avec credentials.
- Exécuter Deno tests et smoke test HTTP Lab ; examiner les logs.
- Si les tests révèlent un défaut, corriger sur la branche PR #6 et redéployer uniquement le Lab.
- Ne pas configurer une origine de production sans confirmation du propriétaire.

## Étape 2 — basculer l'appel frontend (après validation Étape 1)

- Identifier le contrat exact attendu par `src/routes/inscription.tsx` et les composants.
- Ajouter un client frontend qui appelle la fonction Supabase sans clé privilégiée.
- Adapter le mapping de réponse si nécessaire.
- Conserver un chemin de retour ou le handler actuel tant que la recette n'est pas réussie.
- Tester chargement, erreurs, affichage vide, CORS, réseau et comportement mobile.
- Ne supprimer le handler TanStack qu'après preuve d'absence d'appelant et tests de non-régression.

## Étape 3 — dépôt et suivi des demandes publiques

- Cartographier le flux complet : formulaire, validation, upload, création, idempotence, suivi, anti-abus et réponse utilisateur.
- Définir un contrat API strict et des erreurs non bavardes.
- Déplacer les limites IP sans faire confiance à un en-tête fourni arbitrairement par le client.
- Vérifier les limites taille/type des fichiers, chemin de stockage privé, contrôle d'accès et nettoyage en cas d'échec.
- Valider génération PDF et accès au document.
- Tester les scénarios nominaux, doublons, abus, payload invalide, fichier invalide, panne Storage et reprise.

## Étape 4 — handlers Direction

- Vérifier JWT côté serveur.
- Revalider profil actif, rôle, établissement et tenant à chaque requête.
- Appliquer moindre privilège et RLS ; ne jamais faire confiance à un identifiant d'établissement fourni par le navigateur.
- Journaliser sans stocker de données personnelles ou secrets inutiles.
- Tester utilisateur non connecté, rôle incorrect, profil désactivé, autre établissement et utilisateur autorisé.

## Étape 5 — synchronisation

Après chaque tranche :
- vérifier le diff et le commit GitHub ;
- exécuter les tests pertinents et conserver les logs ;
- vérifier l'état Lab après déploiement ;
- mettre à jour les cartes/checklists Trello concernées ;
- documenter précisément les résultats ;
- laisser PR en draft et ne pas fusionner sans autorisation explicite.

## Interdictions persistantes

Pas de migration, écriture, déploiement, seed, test de données, changement de configuration ni action de nettoyage sur Supabase Production. Pas de merge PR #6/#8. Pas de clé secrète dans le code, dans le ZIP, dans les logs ou dans la conversation.
