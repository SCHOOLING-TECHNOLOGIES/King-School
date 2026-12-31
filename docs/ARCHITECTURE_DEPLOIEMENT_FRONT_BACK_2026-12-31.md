# Architecture de déploiement — front-end, backend et source de vérité

Date de décision : 31 décembre 2026

## Décision validée

- **Vercel : front-end uniquement.** Aucun handler métier, runtime TanStack serveur, service administratif ou backend complet ne doit y être hébergé.
- **Supabase : backend d'exécution.** PostgreSQL, RLS, Storage privé et Edge Functions/API portent les opérations métier.
- **GitHub : source de vérité du code.** Le dépôt conserve le front-end, le backend non migré, les migrations SQL, les fonctions Edge, les tests, les workflows et les documents.
- L'hébergement full-stack de l'application complète reste reporté jusqu'à ce que le produit ait pris forme.

## État réel le 31 décembre 2026

### Vercel

- Le projet `king-school-frontend` utilise encore le framework `tanstack-start-lovable`. Les déploiements inspectés sont de type `LAMBDAS`, donc ils embarquent un runtime serveur et ne respectent pas la cible front-only.
- Trois fichiers SaaS ont été brièvement écrits par erreur sur `main`, puis retirés de `main` et replacés dans les branches PR #6 et #8. Le lien Git Vercel a déclenché plusieurs builds Production pendant cette fenêtre.
- Dernier déploiement Production lu : `dpl_HJJFMUQWf1NbJnJBbi9kB6rVDPTz`, commit `961b33a6c9a20aa7a1c65d0de5ba80daa8b35c16`, type `LAMBDAS`. Il porte les alias `king-school-frontend.vercel.app`, `king-school-frontend-schooling-technologies.vercel.app` et `king-school-frontend-git-main-schooling-technologies.vercel.app`.
- Le déploiement antérieur du 28 décembre (`dpl_BWwsQi3TSQb8zGnUXqunmZz46iE7`) est également de type `LAMBDAS`. Aucun ancien déploiement statique front-only n'a été retrouvé comme cible de rollback.
- Pour empêcher de nouveaux builds Git : Ignored Build Step configuré à `exit 0` et previews désactivées. Vercel a accepté la mise à jour ; son résumé API ne renvoie toutefois pas le champ Ignored Build Step.
- La politique avancée `deploymentPolicy` a été refusée par le plan Hobby (403 `pro_plan_required`). Aucun upgrade n'a été demandé.
- Le site existant est laissé en place ; aucun rollback ni pause Production n'a été déclenché. Ne pas lancer un autre build avant que le front-only soit prêt.

### Supabase

- Security Lab Free : `rwlauafxswyuxwortzeo`, 35 tables, 31 migrations ; cinq Edge Functions actives : `quota-gate` v3, `saas-catalog` v6, `saas-checkout` v4, `saas-opt-webhook` v3 et `ministere-statistiques` v3. Le webhook OPT est public avec vérification HMAC ; les quatre autres exigent un JWT Supabase. `ministere-statistiques` reste fermé tant que les deux flags d'approbation ne sont pas explicitement activés.
- Production : `movysiygwvockkgxamof`, 30 tables, 14 migrations ; une ancienne `quota-gate` v1 y est active (JWT requis), avec l'ancien chemin Parent et rôle Préfet seulement. `saas-catalog`, `saas-checkout` et `saas-opt-webhook` n'y sont pas déployées. Les quatre fonctions mises à jour sont candidates dans PR #8.
- La branche Supabase liée `main` reste `MIGRATIONS_FAILED`.
- La table de migrations Production n'a reçu aucune migration candidate PR #8. L'enum `app_role` n'inclut pas encore `admin`/`minedu_admin`, `roles_attribues` est absente et `matieres.domaine` manque ; ces deux migrations préalables sont maintenant dans PR #8. `user_roles` contenait zéro ligne au dernier contrôle.

### Backend source

- Le dépôt compte 83 appels `createServerFn` dans 11 modules et six modules `*.server.ts` partagés.
- `saas-catalog` calcule le tarif depuis l'effectif actif et le rôle vérifiés côté serveur ; il ne lance aucun checkout.
- `quota-gate` contrôle une consommation interne à l'échelle école et refuse Parent. Les définitions de quotas restent à zéro dans le Lab ; aucune politique de quota IA publique n'est activée.
- L'écran `AbonnementPanel` utilise `src/lib/saas-catalog.ts` via `createClientOnlyFn`, transmet l'établissement actif, et laisse l'Edge Function revalider les droits. Le cache est isolé par établissement.
- Les domaines inscriptions, Storage, dossiers, PDF, scolarité, notes, bulletins et vie scolaire restent principalement dans TanStack Start et doivent être migrés progressivement.

## Garde-fous

1. Ne pas réactiver les previews Vercel tant que le build ne produit pas uniquement des assets front-end, sans Lambdas.
2. Ne jamais placer `service_role` ou une clé secrète dans `VITE_*`, un asset navigateur, du HTML ou le dépôt.
3. Ne pas fusionner la PR #8 et ne pas appliquer de migration métier en Production sans revue, sauvegarde, Preview fonctionnelle, tests RLS, test de rollback et Go/No-Go explicite.
4. Exécuter les tests HTTP depuis un runner dédié vers Supabase Security Lab ; Vercel ne doit pas servir de backend de recette.
5. Définir `KS_ALLOWED_ORIGINS` avec le domaine exact du front-only seulement lorsque ce domaine sera stable.
6. Conserver l'historique FlexMobile pour audit, mais ne pas réactiver ce fournisseur de paiement ; le code OPT Gateway est déployé en Lab mais reste fermé faute des secrets de test et d'une configuration marchand vérifiée.

## Prochain ordre d'exécution

1. Lire les logs de replay de la Preview Supabase liée à `main` ; réparer l'historique sans réécrire celui de Production.
2. Ajouter le secret `SUPABASE_SERVICE_ROLE_KEY` dans GitHub > Settings > Environments > `king-school-lab-e2e`, puis exécuter et nettoyer le parcours E2E HTTP.
3. Migrer les domaines métier restants de TanStack vers Supabase Edge Functions/API avec RLS en défense en profondeur.
4. Finaliser la matrice de fonctionnalités Pro/Premium et fair-use IA ; garder les quotas publics à zéro tant qu'ils ne sont pas décidés.
5. Configurer les secrets sandbox dans Supabase, confirmer les frais côté client dans le compte marchand, puis exécuter la recette externe checkout/webhook. Le paiement reste fermé avant cette étape.
6. Construire un artefact front-end statique ou vérifier explicitement qu'aucune Serverless Function ne sort du build ; seulement ensuite réactiver une preview Vercel.
7. Les décisions Production et d'hébergement global restent soumises à approbation explicite.


## OPT Gateway — état exécuté dans le Lab au 31 décembre 2026

- Deux fonctions de paiement actives : `saas-checkout` v2 (JWT requis) et `saas-opt-webhook` v3 (HMAC obligatoire, pas de JWT Supabase). Les sources déployées, y compris le helper HMAC partagé, ont été relues et correspondent aux fichiers GitHub.
- Le checkout refuse toute clé autre que `sk_test_` et reste fermé sans secret webhook, flag `OPTGATEWAY_WEBHOOK_CONFIGURED=true`, méthodes marchand actives, URL de retour HTTPS et configuration « frais payés par le client ».
- Le webhook vérifie HMAC-SHA256 du corps brut et le timestamp de 5 minutes avant tout parsing JSON ; déduplique l'identifiant événement et renvoie 503 sur panne Supabase afin de déclencher les nouvelles tentatives du prestataire.
- Le test SQL de la machine d'états et du remboursement est passé en transaction puis annulé. Zéro transaction/abonnement/intent OPT résiduel.
- Un remboursement ne bloque pas automatiquement les données scolaires : transaction `refunded`, intent `review_required`, examen humain ; l'abonnement reste actif tant qu'une décision manuelle n'est pas prise.
- Aucune transaction OPT Gateway réelle ou sandbox n'a été envoyée. Il manque les secrets `sk_test_` et `whsec_`, la validation des frais dans le compte marchand et l'URL HTTPS définitive.


## Fonctions Supabase exécutées — état 31 décembre

- `quota-gate` v3 et `saas-catalog` v4 sont actives avec JWT obligatoire.
- `saas-checkout` v2 est active avec JWT obligatoire et garde-fous sandbox/configuration complète.
- `saas-opt-webhook` v3 est active sans JWT Supabase, avec validation HMAC-SHA256 sur le corps brut.
- Les versions v2 du checkout et v3 du webhook, avec leurs helpers partagés, ont été relues dans Supabase après déploiement ; les fichiers correspondent à GitHub.
- Le bouton UI reste désactivé tant que le catalogue ne retourne pas `checkout_available=true`.
- Aucun secret marchand n'a été ajouté par cette intervention, aucune requête externe et aucun paiement n'ont été déclenchés.


## Quarantaine d'incertitude checkout — 31 décembre 2026

- Migration Lab `20261231105631_opt_checkout_quarantine_uncertain_provider_response`.
- RPC `ks3_mark_checkout_intent_review(uuid,text)` réservée à `service_role`.
- La version 2 de `saas-checkout` met l'intent en revue manuelle si l'appel OPT est incertain (timeout/rupture, réponse invalide, montant divergent ou persistance de session impossible), puis empêche une deuxième tentative pour l'école.
- SQL transactionnel validé : première intention mise en quarantaine, deuxième tentative bloquée, ROLLBACK et aucun intent résiduel.
- Le checkout reste fail-closed tant que les secrets test et le webhook marchand ne sont pas configurés.

- Dernière CI PR #6 : run #199 SUCCESS sur le SHA `4fde1b09848696b5ed672beac94e5b7e7a8b6041` ; Deno check des quatre fonctions, tests helper OPT, tests app, build et scan des assets.
- Le dépôt GitHub est encore public au contrôle final. Scan ciblé des fichiers de configuration, workflows et fonctions sans clé réelle détectée ; seul un secret webhook synthétique apparaît dans les tests. Ce scan ne couvre pas tout l'historique Git.


## Écart de la fonction Production préexistante — 31 décembre 2026

Production possède une fonction `quota-gate` v1 active, non créée par ce chantier :
- `verify_jwt=true`, code SHA `61cfd7d181ffabd616e719ef7af65ed2424449ff128a862d62091884353a27f9` ;
- accepte les audiences `school` et `parent` ;
- vérifie le seul rôle `dir` pour l'école et le seul rôle `parent` pour Parent ;
- utilise les variables historiques `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` ;
- le RPC Production autorise encore les deux audiences ; les six définitions de quota Production sont toutefois toutes `school`, sans plan ni usage.

L'enum Production manque `admin` et `minedu_admin`, la table `roles_attribues` et la colonne `matieres.domaine`. PR #8 contient les deux migrations préalables (61228, 61409), les migrations SaaS/quota/OPT et les quatre Edge Functions sources. Elles sont candidates, non appliquées. Il faut résoudre la Preview `main` avant tout déploiement. Ne pas mettre à niveau `quota-gate` seule : son nouveau contrat dépend de ces migrations.


## Mise à jour du checkout OPT et de la visibilité RLS — 31 décembre 2026

- Deux migrations supplémentaires ont été exécutées uniquement au Lab : `20261231110956_opt_school_billing_read_scope` et `20261231111151_add_checkout_intent_fk_indexes`. Le Lab compte désormais 30 migrations ; Production reste à 14.
- Les abonnements et transactions ne sont plus lisibles par Parent. Le payeur d'école actif (Préfet `dir` ou DA `admin`) peut lire les données de facturation de son établissement ; aucun droit de modification direct n'est accordé à authenticated.
- Trois index checkout FK ont été ajoutés au Lab. L'Advisor des FK est passé de 8 à 5 alertes ; les cinq restantes correspondent aux index composites inversés conservés sans doublon.
- Test SQL multi-écoles : création de deux intentions, idempotence, session attachée, confirmation, rejeu, remboursement en revue manuelle et montant divergent mis en quarantaine ; rollback complet et zéro résidu.
- Les sources des quatre Edge Functions actives et du helper HMAC ont été comparées octet pour octet aux fichiers servis par Supabase ; correspondance confirmée.
- Les clés OPT test et webhook n'ont pas été ajoutées ; aucune requête externe ni paiement n'a été envoyé.


## État du catalogue, du paiement et des retours — 31 décembre 2026

- Version Lab servie : `saas-catalog` v6 (JWT) et `saas-checkout` v4 (JWT) ; sources servies identiques à GitHub.
- Le catalogue ne révèle le détail d'un abonnement ou d'une tentative qu'au payeur enregistré. Aux autres opérateurs actifs de l'école il ne renvoie qu'un verrou `checkout_blocked`, pour éviter les doubles paiements sans exposer les références bancaires.
- Le checkout reste fail-closed jusqu'à ce que le domaine de retour HTTPS soit autorisé par `KS_ALLOWED_ORIGINS`, l'URL d'annulation (si définie) corresponde à la même origine, et les paramètres marchands soient complets.
- L'écran utilise `estCheckoutBloque` ; il bloque abonnement actif, tentative non expirée, expiration inconnue et revue manuelle. Les états failed/cancelled/expired peuvent autoriser une nouvelle demande après contrôle.
- Deux routes authentifiées sont ajoutées : `/paiement/retour` et `/paiement/annule`. Le retour browser ne valide jamais une transaction ; le webhook HMAC seul confirme l'abonnement.
- RLS vérifiée via utilisateurs synthétiques en transaction rollbackée : payeur Préfet voit souscription/transaction (1/1) ; DA non payeur de même école (0/0) ; Parent même école (0/0) ; payeur autre école (0/0).


## Nettoyage du faux chemin de paiement / mode SaaS — 31 décembre 2026

- L'ancien module `saas.functions.ts` a été supprimé : catalogue vide, simulateur de souscription qui refusait toute demande et lecteur de mode de présentation devenu redondant. Dashboard, assistant, scolarité, résultats, présences et bannière réseau utilisent maintenant le contexte d'espace authentifié (`role` + établissement actif) sans requête `createServerFn` supplémentaire. Ce mode ne conditionne pas l'accès au paiement ; seuls les rôles/établissements et les contrôles métiers serveur/RLS déterminent les droits.
- Le mock `FlexPayMock` et le type `abonnement_parent` du faux fournisseur ont été supprimés avec son test. L'architecture de paiement active est désormais uniquement OPT Gateway, école-only, sous forme d'Edge Functions et de RPC.
- La bannière réseau reçoit explicitement l'ID de l'établissement actif depuis AppShell ; le cache `mode-acces-produit` n'est plus utilisé. Ce nettoyage réduit l'inventaire à 83 appels `createServerFn` dans 11 modules. Il ne modifie aucune permission serveur ni politique RLS.


## Mise à jour — Edge Function des statistiques anonymisées du Ministère (31 décembre 2026)

- Fonction déployée uniquement dans le Security Lab : `ministere-statistiques` v3, `ACTIVE`, `verify_jwt=true`.
- Bundle SHA-256 : `0954449d405c629b5feb2c020c8d4c2bc25866320c4927c05e2a2cbd5d2a3d4b`. L'entrypoint et le helper `_shared/ministere.ts` servis par Supabase ont été comparés aux fichiers GitHub : correspondance exacte.
- RPC `public.statistiques_ministere()` : `SECURITY DEFINER`, exécutable par `service_role` seulement ; `anon` et `authenticated` sont refusés.
- Contrôle de forme JSON et des seuils : succès. Les comptes globaux inférieurs à cinq sont masqués ; les groupes Ville exigent au moins cinq écoles ; les groupes Niveau appliquent le seuil documenté. Les valeurs agrégées n'ont pas été copiées dans ce rapport.
- Garde-fou de release : `MINISTERE_STATS_RELEASE_APPROVED=false` est codé en dur dans `supabase/functions/_shared/ministere.ts`. Même si les deux flags d'environnement existaient déjà, la constante `false` interdit la diffusion. Après accord formel, une ouverture exigera un commit revu qui active la constante ET les deux flags `KS_MINISTRY_STATS_ENABLED=true` / `KS_MINISTRY_STATS_POLICY_APPROVED=true`, en plus du rôle `minedu_admin`. Le connecteur ne permet pas d'inspecter le magasin de secrets Edge Functions ; le verrou source garantit donc la fermeture indépendamment de son état.
- Aucun compte réel Ministère créé, aucun accès public activé, aucune donnée Production consultée/modifiée et aucune fonction déployée en Production.
- Validation HTTP avec un JWT `minedu_admin` synthétique et approbation formelle du Ministère restent à exécuter avant activation. Définir aussi `KS_ALLOWED_ORIGINS` lorsque le domaine front-only sera stabilisé.


## Statistiques Ministère — Lab, désactivées par défaut (31/12/2026)

- RPC `public.statistiques_ministere()` ajoutée au Lab via migration `20261231114454_ministere_statistiques_anonymisees`.
- Edge Function `ministere-statistiques` active, version 2, JWT obligatoire. Bundle SHA `4fe08c0d40aca93ac6e939233ebd78a21d9d2a68f2ac741796106ac6192c71f8`, source/helper vérifiés identiques à GitHub.
- La fonction exige un profil actif et l'unique rôle `minedu_admin` sans établissement dans les deux tables d'attribution, puis valide le JWT et l'agrégat.
- Garde-fous : seuil provisoire k=5, ville/niveau seulement si le groupe couvre au moins cinq établissements ; détails de sexe masqués si l'un des groupes est inférieur à cinq.
- Deux flags indépendants sont requis : `KS_MINISTRY_STATS_ENABLED=true` et `KS_MINISTRY_STATS_POLICY_APPROVED=true`. Ils ne sont pas configurés par cette intervention ; la réponse reste 503 par défaut.
- Aucun compte `minedu_admin` n'existe dans le Lab. Les statistiques réelles observées au Lab sont donc toutes masquées ; aucun test HTTP institutionnel n'est déclaré réussi.
- Production n'a pas `public.roles_attribues`. Le SQL Production demeure dans `docs/propositions-schema/04_ministere_statistiques_anonymisees.sql`, non exécuté et non placé dans `supabase/migrations/`. Aucun déploiement Edge Production.
- L'ancien `ministere.functions.ts` a été retiré ; le tableau Ministère appelle désormais `ministere-statistiques`.


### Verrouillage de release (mise à jour)

- `ministereStatsReleaseAllowed()` applique la constante source `MINISTERE_STATS_RELEASE_APPROVED=false` avant les deux flags d'environnement.
- Tests Deno : validation séparée des deux flags, puis preuve que `true/true` ne suffit pas tant que le verrou source reste à `false`.
- Toute activation future exige un changement de code revu après approbation officielle MINEDU, puis la configuration des deux flags.
