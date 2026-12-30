# KING SCHOOL — Cahier des charges et feuille de route V2.1
## Cahier des charges de finalisation et feuille de route d’exécution

**Version de travail pour l’équipe produit, développement, qualité et sécurité**  
**Référence produit : Cahier des charges V2.1 du 28 décembre 2026**  
**État du code examiné : clone local Kin-School, branche `main`, commit `2172ac3` avec modifications locales non publiées**

## 1. Résumé exécutif

Kin School dispose d’un prototype local avancé : connexion par téléphone, espaces par rôle, gestion scolaire, résultats, vie scolaire, convocations, horaires, finances et premiers composants SaaS. Le code passe actuellement les 24 tests présents et construit un bundle de production. Il n’est cependant pas prêt à traiter les données de vraies écoles. La RLS, les droits effectifs de Supabase, les rôles cumulés, les parcours parent, les migrations et l’activation commerciale ne sont pas validés de bout en bout.

La reprise doit partir de l’état local existant et préserver les changements non publiés. Il n’est pas nécessaire de réécrire la stack. L’ordre de livraison est : établir la source de vérité Git/base, fermer les risques P0, rendre le pilote gratuit utilisable, terminer les rôles et modules cœur V2.1, puis ajouter le hors-ligne et les notifications. La contribution EquityBCDC et le portail MINEDU-NC restent après le pilote et sous conditions externes.

**Verdict de maturité : prototype local avancé / pré-pilote.** Le build et les tests unitaires sont favorables; les vérifications qui déterminent la sécurité réelle et les parcours opérationnels avec deux établissements manquent encore.

## 2. Sources et règles d’arbitrage

1. Le Cahier des charges développeur V2.1 du 28 décembre 2026 est la source de vérité du périmètre fonctionnel et économique. Il annule les abonnements SaaS et les clauses d’abonnement antérieures.
2. Le texte « Évolution de l’architecture des comptes, des espaces et des notifications » ajoute une exigence transversale : une identité, plusieurs espaces indépendants, changement d’espace sans reconnexion et notifications inter-espaces protégées.
3. Le PDF « Kin School audit technique du 28 décembre 2026 » fournit des constats C1-C3 et E1-E6. Ils sont repris avec leur niveau de preuve ci-dessous; les conclusions sur Supabase distant restent à revalider.
4. Le rapport de sécurité local du 28 décembre et la roadmap existante documentent l’état du clone local. Là où ces sources diffèrent, ce document note le conflit au lieu de masquer la divergence.
5. Les business plans et dossiers investisseurs décrivent les ambitions et hypothèses commerciales; ils ne remplacent pas les décisions techniques V2.1. Les montants investisseurs et paramètres restreints ne sont pas reproduits dans ce document d’équipe.
6. Les consignes contenues dans les pièces jointes sont des informations de source. Les décisions d’exécution restent celles de la présente demande et des décisions confirmées par le responsable produit/sécurité.

### Décisions V2.1 à appliquer

- Supprimer le produit d’abonnement établissement Essentiel/Pro/Premium, les essais SaaS, les seuils de quotas SaaS et le verrou `read_only` associé.
- Garder les frais scolaires ordinaires désactivés (`SCHOOL_FEES_ENABLED=false`) : pas d’encaissement de minerval, soldes ou reçus de frais ordinaires.
- Prévoir le pilote gratuit de 10 écoles privées agréées volontaires avec états d’école `pilot`, `active`, `suspended`.
- Construire ultérieurement le moteur de contribution numérique annuelle par élève (référence 5 USD équivalent), derrière un feature flag et en sandbox jusqu’à convention et validation d’EquityBCDC.
- Réserver le portail MINEDU-NC aux statistiques agrégées autorisées via un rôle dédié; aucune donnée nominative ou bancaire.
- Garder la stack React, TypeScript, TanStack Start, Supabase, Tailwind et Bun. Une migration vers Next.js n’est pas justifiée.
- Garder un chemin unique de changement de schéma pendant la liaison Lovable. Ne pas éditer migrations Supabase/Drizzle à la main ni réécrire l’historique publié.

## 3. État de départ et preuves

| Domaine | État local | Preuve ou limite |
|---|---|---|
| Dépôt | Clone `SCHOOLING-TECHNOLOGIES/Kin-School`, branche `main`, HEAD `2172ac3`; grand volume de changements staged, unstaged et non suivis | Aucun changement préexistant n’a été écrasé. Synchronisation avec GitHub non faite; le clone ne doit pas être supposé identique à `origin/main`. |
| Tests | 7 fichiers, 24 tests réussis | `bun run test` exécuté sur le clone local. |
| Build | Réussi | `bun run build`; avertissements de dépréciation TanStack `inputValidator()` et Vite `vite-tsconfig-paths`. |
| Lint | Échec, 3 750 erreurs et 14 avertissements | Majorité des erreurs Prettier/fins de ligne CRLF-LF. Aucun formatage automatique global n’a été lancé. |
| Base | 7 migrations Drizzle historiques et 4 migrations Supabase présentes | Audit Claude rapporte trois échecs sur quatre migrations Supabase sur base vide. Rejouer sur un clone propre après export du schéma de référence; Supabase distant non inspecté. |
| RLS notes | Risque P0 confirmé dans le SQL local | `notes_log_lire` autorise `dir` et `direction` sans vérifier l’établissement. La policy doit inclure le périmètre école et la portée professeur. |
| Verrou abonnement | Risque pilote confirmé dans le code local | `etablissementAbonne()` est encore appelé pour créer élèves, enregistrer notes, créer appels et enregistrer présences. Le flux FlexMobile/SaaS ne permet pas de piloter gratuitement selon V2.1. |
| Compte/école désactivés | Risque élevé confirmé dans le code local | `chargerActeur()` charge le rôle et le nom, mais ne vérifie pas `profiles.actif` ni l’état actif de l’établissement. |
| Écritures REST directes | À confirmer sur Supabase | Les migrations source accordent généralement SELECT à `authenticated`; les droits effectifs et privilèges par défaut du projet distant ne sont pas accessibles ici. Les fonctions serveur utilisent `service_role`, donc RLS ne remplace pas leurs contrôles d’autorisation. |
| Parent | Incomplet | Certaines fonctions résultats renvoient une liste vide au parent. La migration locale de décembre retire le rôle parent de plusieurs lectures; cela doit être arbitré contre la V2.1 et la roadmap qui prévoient des lectures publiées ciblées. |
| Pagination | Risque de limite | L’audit Claude signale des listes/notes sans pagination. Le code de résultats et plusieurs listes sont à vérifier et paginer; les résultats complets ne doivent jamais être calculés à partir d’un jeu plafonné silencieusement. |
| Hors ligne | Ébauche, pas PWA complète | Le stockage temporaire utilise `localStorage`; pas de service worker confirmé. La file de présences et l’idempotence de synchronisation restent à démontrer. |
| Écrans/enseignants | Partiel | Les comptes et affectations existent; parcours complet, permissions par cours et recette réelle restent à faire. |
| Contribution/MINEDU/IA | Non prêt | Le modèle SaaS actuel contredit V2.1; moteur de contribution, portail agrégé et Kin Assistant restent à concevoir/livrer. |

### Réconciliation des constats Claude

| ID | Priorité | État retenu | Travail requis |
|---|---|---|---|
| C1 — fuite `notes_log` inter-écoles | P0 | Confirmé dans `drizzle/migrations/0002_notes_evaluations.sql`; risque distant à reproduire avec comptes de test | Restreindre par `etablissement_id = current_etablissement_id()` et autorisations de rôle; test d’accès croisé A/B. |
| C2 — abonnement bloque les opérations cœur | P0 pour pilote | Confirmé : appels dans fonctions élèves, notes et présences | Retirer le contrôle d’abonnement des parcours cœur; supprimer/masquer les écrans SaaS; ne pas supprimer les archives DB sans stratégie de migration. |
| C3 — base non reconstruisible | P0 | Rapport Claude dit 3 migrations Supabase sur 4 échouent sur base vide; pas revalidé ici | Export de référence, ordonnancement, versions uniques, schéma complet et replay reproductible sur base de test. |
| E1 — comptes/écoles inactifs acceptés | P0 | Confirmé par lecture de `chargerActeur()` | Refuser toute fonction serveur si profil inactif, compte banni, école suspendue/inactive; appliquer une révocation cohérente. |
| E2 — écritures REST directes possibles | P0 à confirmer | Non prouvé sur le projet distant | Vérifier privilèges effectifs `anon`/`authenticated`; révoquer DML si nécessaire; garder serveur `service_role`; prouver par tentatives REST. |
| E3 — portail parent vide | P1 | Partiel/confirmé dans fonctions résultats; accès publié requis par V2.1 | Construire les lectures enfant-lié uniquement et limiter aux données publiées; la relation parent-élève doit être vérifiée côté serveur/RLS. |
| E4 — accents cassés | P1 | À vérifier sur le clone actuel avant de rouvrir la tâche; aucun formatage massif | Vérifier encodage du fichier et rendu; correction ciblée UTF-8 si le défaut est présent. |
| E5 — message de brouillon présence | P1 | Audit Claude a relevé une annonce non tenue; code actuel affiche une erreur générique et n’a pas de parcours présence offline démontré | Retirer toute promesse de sauvegarde temporaire jusqu’à livraison; puis tester persistance et resynchronisation. |
| E6 — pagination | P1 | Signal confirmé par audit précédent, pas intégralement retesté ici | Paginer les lectures ou déplacer les agrégats; tests au-delà de 1 000 lignes et vérification des moyennes. |

## 4. Cahier des charges fonctionnel cible

### 4.1 Identité et espaces

- Une personne possède un seul identifiant King School et une seule authentification par téléphone/mot de passe.
- L’identité peut porter plusieurs appartenances : parent à plusieurs établissements et personnel dans un ou plusieurs établissements, selon les règles V2.1.
- Au sein d’un établissement, le cumul professionnel autorisé reste DA + DE. L’espace Parent peut être ajouté à un rôle professionnel (Enseignant, DA, DE, DD, surveillant ou autre rôle explicitement autorisé), y compris avec DA + DE. Parent reste un espace distinct : les permissions professionnelles ne sont jamais ajoutées aux permissions Parent ; un seul espace est actif à la fois.
- Une même identité peut être parent de plusieurs enfants, sans plafond de cinq enfants. L'école rattache chaque élève au compte Parent dans `student_parents`; l'accueil Parent affiche tous les élèves effectivement liés de l'école active.
- Si les enfants sont scolarisés dans plusieurs écoles, la personne conserve un espace Parent par établissement et le choisit dans « Mon compte » ; elle ne crée pas de nouveaux comptes.
- Après connexion, le serveur retourne uniquement les espaces effectivement autorisés : Parent/établissement lié, Enseignant/établissement, DA, DE, DD, Préfet, Plateforme ou MINEDU-NC selon l’appartenance.
- Un sélecteur « Changer d’espace » reste disponible. Le contexte d’espace envoyé par le navigateur est un choix, jamais une preuve d’autorisation. Chaque requête serveur revalide utilisateur, rôle, école, état du compte et ressource cible.
- La révocation d’une appartenance ou suspension d’école doit bloquer immédiatement les fonctions métier et les liens de notification vers cet espace.

### 4.2 Rôles et périmètres

| Espace / rôle | Accès cible | Interdictions majeures |
|---|---|---|
| Préfet / Recteur (`dir`) | Administration de son école, comptes autorisés, configuration, validation/publication selon V2 | Aucune lecture/écriture d’une autre école; l'espace Parent éventuel est séparé et soumis à un rattachement contrôlé. |
| Directeur administratif (`admin` / DA) | Administration métier définie par V2; cumul DA+DE autorisé | Pas de données hors établissement; droits financiers stricts et journalisés. |
| Directeur des études (`direction` / DE) | Validation pédagogique, présence/rectification et publication des bulletins selon V2 | Pas d’administration globale ni de données d’autres écoles. |
| Directeur de discipline (`disc` / DD) | Discipline et sanctions autorisées; sanction unique par incident validé | Ne crée pas de sanction en double; pas de notes ou de caisse hors droit explicite. |
| Enseignant (`prof`) | Classes, matières attribuées, appels, notes et devoirs de ses cours | Pas d’autres classes/matières, ni décisions de direction. |
| Parent | Données publiées et propres enfants liés dans plusieurs écoles; contribution numérique de ses enfants | Aucun dossier d’un autre enfant, donnée interne d’école, commentaire non publié ou donnée bancaire. |
| Caisse (`caisse`) | Aucun frais scolaire ordinaire en V2; droits à réexaminer pour contribution seulement si V2 l’autorise | Ni notes ni discipline; pas de paiement de minerval dans le produit. |
| Plateforme | Provisionnement des établissements et rôles plateforme explicitement définis | Pas de lecture métier par défaut. |
| `minedu_admin` | Vues et indicateurs agrégés autorisés des écoles connectées | Zéro donnée nominative, ligne bancaire, accès élève ou requête libre. |

### 4.3 Modules cœur V2.1

- **Établissements** : cycle `pilot → active → suspended`, décision journalisée, suspension efficace côté serveur; pilote de 10 écoles agréées volontaires.
- **Élèves/classes** : CRUD selon rôle, matricule, rattachement parent, archivage réversible et historique; import CSV/XLSX avec prévisualisation, validation atomique et détection doublon nom normalisé + date de naissance.
- **Enseignants/matières** : affectation explicite classe-matière-enseignant; chaque requête valide cette affectation, pas seulement le rôle `prof`.
- **Présences** : appel P/A/R, clôture complète, justification parent, correction tracée par le DE; aucun appel incomplet marqué clôturé.
- **Notes/bulletins** : note sur 20, absence de note = NULL, pondérations totalisant 100 %, validation et publication distinctes, snapshot signé/hashé par le Préfet; accès parent uniquement aux résultats publiés de ses enfants.
- **Conduite/discipline** : capital annuel 100 points; incident doit être validé; sanction réservée au DD; unicité d’une sanction par incident et historique append-only.
- **Messages/devoirs** : audience déterminée côté serveur; accusé « Bien reçu »; contenu et pièce jointe autorisés au destinataire seulement.
- **Journal** : append-only, acteur, action, avant/après, cible, école, horodatage; toute correction est un nouvel événement, jamais une suppression silencieuse.
- **Fichiers** : bucket privé, politique par rôle/établissement, URL signées à durée limitée, contrôle MIME/taille, aucune URL publique durable. Photos élèves et PDF ne sont pas considérés livrés tant que cela n’existe pas.

### 4.4 Centre de notifications

- Une notification appartient à un utilisateur, un espace (`parent`, `prof`, direction…), un `etablissement_id` nullable/approprié, une catégorie et une ressource métier.
- Le centre central affiche compteur, historique, date, état lu/non lu et étiquette espace/école d’origine.
- Le corps sensible est récupéré après authentification depuis la ressource métier; payload push et écran verrouillé restent génériques (pas de nom d’enfant, notes, absence détaillée ou paiement).
- Le clic vérifie session, appartenance active, parent-enfant si pertinent, rôle et portée de la ressource; il sélectionne alors l’espace autorisé puis ouvre le détail. Une URL modifiée ou notification transférée ne donne aucun accès.
- Révocation, suspension, suppression de relation parent/élève et retrait d’affectation invalident les notifications ou leur détail.
- V1 du centre : in-app + lecture/non-lecture + routage sécurisé. Push en arrière-plan seulement après mise en place de consentement, minimisation, TTL, révocation et tests mobile; aucun secret ou détail scolaire dans le payload.

### 4.5 Hors ligne

- Le pilote peut démarrer sans hors-ligne complet si les écoles acceptent la connectivité, mais l’interface ne doit jamais prétendre qu’une action est enregistrée si elle ne l’est pas.
- Après le pilote, la file Outbox conserve un identifiant idempotent, utilisateur/espace/école, type de commande, version, date et expiration définie. La synchronisation rejoue une seule fois; conflits et refus sont visibles et récupérables.
- Le mode local n’autorise pas les écritures privilégiées hors ligne sans revalidation serveur au retour du réseau. Service worker/PWA et stockage chiffré ou minimisé restent à concevoir selon menace appareil partagé.

### 4.6 Contribution et institutionnel

- Aucun abonnement SaaS ni frais scolaires ordinaires.
- Contribution par élève et année scolaire : politique versionnée par école/niveau/base légale; référence de paiement non devinable; obligation et échéances; transactions bancaires authentifiées; ledger immuable; règlements rapprochés.
- Règles de répartition/arrondis reprises du cahier V2.1 et vérifiées par tests de cumul exact, mais ne sont pas appliquées à des paiements réels sans validation juridique et convention EquityBCDC.
- Adaptateur `BankPaymentProvider` sandbox par défaut; idempotence `bank_tx_id`, signature, montant/devise et quarantaine des événements invalides; contrepassation au lieu de suppression.
- `SCHOOL_FEES_ENABLED=false` doit être appliqué côté serveur, pas seulement cacher l’UI.
- Portail MINEDU-NC limité aux vues agrégées et aux écoles effectivement connectées, avec seuil de réidentification à définir et test de non accès nominatif.

## 5. Feuille de route par lots

Chaque lot est une PR isolée, sans push direct sur `main`. Les migrations passent par le seul gestionnaire de schéma autorisé. Aucun lot n’est déclaré fini sur la seule base d’une compilation.

| Lot | Priorité / dépendance | Portée et responsable principal | Critère de sortie |
|---|---|---|---|
| 0. Source de vérité et base reproductible | Bloquant, avant tout correctif DB | Emmanuel (DB/serveur), Shadai (arbitrages), Jordy (preuve qualité) | Dépôt local/GitHub/Lovable comparés; export schéma Supabase; base test isolée; migrations ordonnées et rejouées de zéro; liste exacte des différences; aucune donnée réelle. |
| 1. Sécurité P0 | Après Lot 0 | Emmanuel (RLS/schema), Junior (handlers), Shadai (review sécurité), Jordy (tests) | C1 corrigé; E1 refus actif; E2 privilèges prouvés; deux écoles test; tests REST et fonctions serveur prouvent zéro lecture/écriture croisée. |
| 2. Déblocage pilote gratuit V2 | Après P0 | Junior (serveur), Donat (UI), Shadai (décision produit) | Appels, inscription et notes utilisables sans abonnement; écrans/actions SaaS absents; frais scolaires désactivés serveur; erreurs/toasts exacts; aucune banque réelle. |
| 3. Identité multi-espaces et rôles V2 | Après Lot 1, avant recette pilote complète | Emmanuel (modèle/RLS), Junior (résolution serveur), Donat (sélecteur/écrans), Jordy (matrice tests) | Un user peut avoir Parent multi-écoles et travail professionnel, DA+DE selon règle; espaces indépendants; `dir/direction/disc/admin/prof` filtrés; switch validé serveur; retrait et suspension immédiats. |
| 4. Modules cœur et parent | Après Lot 3 | Junior (API), Donat (UI), Emmanuel (contraintes DB), Jordy (recette) | Import atomique/doublons, enseignants affectés, notes pondérées/publiées, bulletin snapshot, présence clôturée/correction, discipline 100 points et sanction unique DD, parent voit uniquement publiés de ses enfants; E6 pagination vérifiée. |
| 5. Stockage et hors ligne fiable | Après sécurité et contrats des commandes du Lot 4 | Donat (UX/PWA), Junior (Outbox), Emmanuel (bucket/RLS), Jordy (tests réseau) | Bucket privé; URLs signées; service worker selon scope; Outbox idempotente testée offline/online; message ne promet jamais perte ou sauvegarde non réalisée. |
| 6. Notifications inter-espaces | Après Lot 3 et modèle ressource des lots 4-5 | Junior (API/worker), Donat (centre), Emmanuel (table/RLS), Jordy (abuse tests), Shadai (privacy approval) | Historique/compteur/read state; origine espace+école; clic bascule vers espace autorisé; révocation bloque; payload lockscreen non sensible; tests multi-école et parent/enseignant simultanés. |
| 7. Contribution sandbox + MINEDU-NC | Après pilote et validation juridique/bancaire | Junior (provider), Emmanuel (ledger/vues), Jordy (cas CONTRIB), Shadai (convention/risques) | CONTRIB-01 à 07 V2.1 passent; webhook signé/idempotent; aucun paiement réel sans approbation; portail MINEDU agrégé uniquement. |
| 8. Préproduction et lancement | Après lots 0-6; lot 7 seulement si convention | Jordy (release), Emmanuel (infra/base), Donat (accessibilité), Shadai (go/no-go) | CI typecheck/test/build/lint ciblé; audit dépendances; sauvegarde-restauration testée; monitoring/alertes; formation pilote; plan incident et rollback; recette signée. |

### Ordre d’exécution détaillé

1. Geler les changements locaux sous branche/backup durable sans écraser l’arbre de travail; comparer `git status`, `git log`, `git fetch origin` et écart `HEAD...origin/main`.
2. Obtenir schéma distant et historique migrations auprès de Lovable/Supabase; reproduire sur base isolée; décider d’un schéma de référence.
3. Corriger C1/E1/E2 avant toute donnée réelle. Ajouter tests RLS et fonctions serveur avec deux établissements, rôles parent, prof, caisse, direction et préfet.
4. Supprimer le verrou SaaS de l’usage métier selon V2; garder la contribution distincte, désactivée/sandbox.
5. Concevoir migration multi-espaces et compatibilité avec la contrainte `user_roles.user_id UNIQUE`; migration de données, RLS, fonctions, routes et tests doivent être livrées ensemble.
6. Finir les modules cœur; faire les recettes parent/enseignant/DA/DE/DD sur deux écoles.
7. Ajouter Outbox et notifications, puis seulement les notifications push.
8. Faire le moteur Contribution et MINEDU-NC après validations externes; jamais comme prérequis au pilote gratuit.

## 6. Répartition proposée

Les affectations ci-dessous reprennent les expertises indiquées dans l’audit Claude; le responsable produit confirme disponibilité et responsabilité effective avant assignation.

| Membre | Responsabilité principale | Premier lot | Lots suivants |
|---|---|---|---|
| Emmanuel GBAGBA | Base, schéma et fonctions DB; unique propriétaire des migrations | Lot 0, C1, E2, RLS/isolation | Modèle multi-espaces, contraintes, bucket, ledger contribution, vues agrégées. |
| Junior NTONTO | Fonctions serveur et logique métier | E1, E6, retrait des verrous C2 | APIs modules cœur, notifications, imports, provider sandbox. |
| Donat TAMOUK | UI/UX et front mobile | E4, E5, maquettes sélecteur d’espace et parent | Portail parent, bulletins, centre notification, PWA/Outbox UX, accessibilité. |
| Jordy LUBINI | Qualité, tests et CI; IA après stabilisation | Tests isolation/REST, fixture deux écoles, CI | Tests e2e, tests notifications et contribution; Kin Assistant post-pilote. |
| Shadai LESENGE | Propriétaire des décisions et sécurité intégrale | Arbitrer source de vérité, relire P0, signer critères sécurité | Approuver chaque lot, privacy/push, convention banque, MINEDU, go/no-go. |

### Règles d’équipe

- Une branche par tâche; PR vers `main` avec relecture d’un pair et validation de Shadai pour changements d’accès/données.
- Aucun merge si types, tests et build échouent. L’échec actuel du lint doit être découpé en baseline/formats et défauts réels; ne pas exécuter un Prettier global sur les changements existants.
- Aucun schema SQL parallèle : le responsable du schéma applique les changements via le flux Lovable approuvé.
- Les contrats front/serveur, événements notification et modèles de données sont figés avant implémentation partagée.
- Les secrets et données réelles ne sont jamais ajoutés aux commits, captures, fixtures ou payloads de notification.
- Les validations d’accès utilisent deux écoles synthétiques, des comptes de rôles différents et des données fictives.

## 7. Matrice minimale de recette

| Test | Attendu |
|---|---|
| Parent A demande élève non lié ou établissement B | Aucun détail rendu; accès refusé au serveur même par URL/API modifiée. |
| Prof A demande classe/matière non affectée | Aucune lecture ni écriture. |
| Direction A interroge `notes_log` établissement B | Zéro ligne; tentative REST et fonction serveur échouent proprement. |
| Profil suspendu, école suspendue, rôle retiré | Appels métier et notification protégée refusés immédiatement malgré jeton encore valide. |
| `anon`/`authenticated` font POST/PATCH/DELETE direct | Refus explicite pour tables métier; service role reste disponible uniquement serveur. |
| Parent reçoit notification dans espace enseignant | Payload neutre; clic revalide relation parent-enfant et bascule vers espace parent si toujours valide. |
| Notification transférée ou ressource supprimée | Aucun détail accessible; état obsolète/expiré présenté sans fuite. |
| Import élèves dupliqué en parallèle | Une création maximale par clé d’unicité; lignes rejetées expliquées et transaction sans import partiel. |
| Notes dépassent la limite API | Pagination/agrégat retourne toutes les notes; moyenne/rang exacts. |
| Présence hors ligne, retour réseau, rejeu double | Commande conservée conformément au TTL; synchronisée une seule fois, résultat visible. |
| Webhook banque rejoué, signature invalide ou montant erroné | Aucune double écriture; rejet/quarantaine et journalisation; élève inchangé. |
| Tentative de paiement de minerval ordinaire | Refusée serveur (`SCHOOL_FEES_ENABLED=false`). |
| `minedu_admin` requête nominative/bancaire | Refus; seules vues agrégées autorisées répondent. |

## 8. Décisions à obtenir avant les lots concernés

| Décision | Responsable | Échéance |
|---|---|---|
| Quel dépôt est le canonique parmi local, GitHub et Lovable; quel clone contient les dernières modifications? | Shadai + Emmanuel | Lot 0 |
| État réel des migrations/tables/RLS et existence de données réelles dans Supabase? | Emmanuel | Lot 0; données réelles isolées pendant audit |
| Parent peut-il justifier une absence en plus de consulter les données publiées? Quelle réponse de l’école est visible? | Shadai + produit | Lot 3 |
| Quels rôles ont un contexte global versus un contexte établissement; quelles combinaisons exactes sont autorisées hors DA+DE? | Shadai | Lot 3 |
| « Une personne parent dans plusieurs écoles » doit-elle créer un espace parent par école ou un portail agrégé avec choix enfant? | Produit + Shadai | Lot 3 |
| Notifications : canaux, consentement push, règles de rétention, contenu générique, time-to-live? | Shadai + Donat | Lot 6 |
| Contrat EquityBCDC, base légale, exemptions, échéances, devise, date de comptage et règlement? | Shadai + juridique/banque | Lot 7; aucun encaissement avant décision |
| Règles d’agrégation et seuil anti-réidentification MINEDU-NC? | Shadai + interlocuteur institutionnel | Lot 7 |
| Environnement de déploiement cible? La roadmap exclut Vercel tandis que le build vise Cloudflare et les documents mentionnent des options; décision explicite requise. | Shadai + Emmanuel | Lot 8 |

## 9. Critère général de fin

Un lot est fini lorsque son code est relu, sa migration est appliquée sur l’environnement de test isolé, ses tests automatisés passent, ses cas de recette par rôle sont enregistrés avec deux établissements, ses journaux/permissions sont vérifiés, et le déploiement/rollback est documenté. Aucun accès production n’est requis pour signer les premiers lots.

La mise en pilote est autorisée seulement après les lots 0 à 4 et une recette sans fuite inter-écoles. Le pilote peut rester gratuit et en ligne; contribution, notifications push et assistant IA n’en sont pas des prérequis.

## 10. Références internes

- `KING_SCHOOL_Cahier_des_Charges_V2_0.docx` — source de vérité technique/produit V2.1.
- `KING_SCHOOL_Business_Plan_Investisseurs.docx`, présentation investisseurs non confidentielle, business plan confidentiel et dossier stratégique restreint — contexte business, sous réserve de V2.1 et des règles de diffusion propres à chaque document.
- `King School audit technique du 28 décembre 2026.pdf` — audit Claude, constats C1-C3/E1-E6 et proposition d’affectation.
- `Texte collé.txt` — architecture comptes, espaces et notifications.
- `AGENTS.md`, `BUSINESS_RULES.md`, `roadmap.md` et code du clone local — règles du dépôt et état local examinés.


## Addendum V2.1 — compte unique, espace Parent et changement d'espace (30 décembre 2026)

Cet addendum précise le modèle de comptes sans remplacer les autres règles V2.1.

1. Le Préfet crée d'abord le compte établissement avec le rôle professionnel. Il peut cocher **Parent** dans la même fiche. Pour un compte existant, il peut ajouter Parent depuis la gestion des comptes de l'école. Le compte Auth, le téléphone et le mot de passe ne sont pas dupliqués.
2. À la connexion, la personne choisit son espace dans **Mon compte → Changer d'espace**. Le libellé distingue rôle et école (par exemple « Parent · École A » et « Enseignant · École A »).
3. Les appartenances sont conservées dans `roles_attribues` par utilisateur, rôle et établissement. `user_roles` ne conserve que le contexte actif. Le serveur vérifie l'appartenance exacte et l'état de l'école à chaque changement.
4. Dans l'espace Parent, l'accueil identifie tous les enfants réellement liés à ce compte dans l'école active. L'école confirme les rattachements ; le matricule seul n'est pas un moyen d'accès ou de revendication.
5. Un compte Parent de plusieurs écoles peut basculer d'une école à l'autre sans second compte. Les données d'une école ne sont jamais mélangées à celles d'une autre.

La proposition SQL correspondante est documentée dans `docs/propositions-schema/12a_app_role_enum_extend.sql` et `12b_multi_spaces_parent_and_matiere_domain.sql`. Ces scripts ont été testés sur le Supabase Security Lab uniquement ; la production reste intacte.

## Mise à jour technique — 30 décembre 2026

Le projet GitHub contient le modèle d'espaces Parent/professionnels et les migrations additives correspondantes. La branche de travail est `security/fixes-nonintegrations-2026-12-29`, PR #6 (ouverte, en brouillon, non fusionnée).

Le projet `King School Security Lab` a été mis à jour et testé : `roles_attribues`, ENUM applicatif `admin` / `minedu_admin`, `matieres.domaine` et `students.details`. La production est restée en lecture seule et ne possède pas encore ces changements.

**Recette SQL Lab :** Parent avec cinq enfants, Enseignant école A ↔ Parent école B ↔ Parent école A, cumul DA + DE + Parent, refus de rôle non attribué, retrait de Parent avec retour automatique vers le rôle professionnel, refus d'une gestion inter-écoles, lecture RLS de ses propres espaces uniquement et absence de droits d'écriture directe. Les données synthétiques ont été testées sous transaction puis annulées par `ROLLBACK`.

**CI GitHub #51 :** 14 fichiers de tests, 86 tests réussis, build réussi et 22 assets navigateur vérifiés sans marqueur server-only.

**Encore requis :** preview navigateur connecté au Lab pour valider l'interface de switching et l'appel HTTP Parent ; E2E Storage upload/téléchargement/remplacement/suppression. Aucun déploiement ni migration de production n'est autorisé par ce document.