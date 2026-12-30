# KING SCHOOL — Amendement au cahier des charges V2.3

**Identité unique, Parent multi-enfants et switching multi-écoles**  
**Projet :** KING SCHOOL — SCHOOLING TECHNOLOGIES  
**Date :** 30 décembre 2026  
**Périmètre :** comptes, rôle Parent, rattachement des enfants et switching multi-écoles

> **État de sécurité :** les migrations et tests décrits comme exécutés l’ont été dans Supabase Security Lab avec des données synthétiques. Le projet Supabase de production n’a pas été modifié. La PR GitHub #6 reste ouverte, en brouillon et non fusionnée.

| Projet | KING SCHOOL — SCHOOLING TECHNOLOGIES |
| --- | --- |
| Date | 30 décembre 2026 |
| Périmètre | Comptes, rôle Parent, rattachement des enfants et switching multi-écoles |
| Statut | Spécification V2.3 — code et Lab synchronisés ; recette SQL réussie ; validation UI/E2E en attente de Preview |

> **PRINCIPE DIRECTEUR**
> Une personne dispose d’un seul compte KING SCHOOL. Elle peut recevoir plusieurs espaces autorisés (par exemple Enseignant et Parent), mais elle ne travaille que dans un seul espace actif à la fois. Chaque espace garde ses propres permissions et son établissement de rattachement.

> **ÉTAT DE SÉCURITÉ**
> Les migrations et tests décrits comme exécutés l’ont été dans Supabase Security Lab avec des données synthétiques. Le projet Supabase de production n’a pas été modifié. La PR GitHub #6 reste ouverte, en brouillon et non fusionnée.

## 1. Décision produit

KING SCHOOL ne crée pas un deuxième compte de connexion lorsqu’un enseignant, un Directeur administratif (DA) ou un Directeur des études (DE) est également parent d’un ou plusieurs élèves. L’identité, le numéro de téléphone et le mot de passe restent uniques. Les rôles sont des espaces attribués à cette identité.

| Combinaison | Règle V2.3 |
| --- | --- |
| Enseignant + Parent | Autorisée ; les espaces Enseignant et Parent restent séparés. |
| DA + Parent | Autorisée ; le Parent ne récupère pas les permissions du DA. |
| DE + Parent | Autorisée ; le Parent ne récupère pas les permissions du DE. |
| DA + DE | Cumul professionnel autorisé, conformément à la règle existante. |
| DA + DE + Parent | Autorisée ; trois espaces/logiques de rôle, un seul actif à la fois. |
| Prof + DA, Prof + DE, DD + Prof, etc. | Non autorisé par défaut ; le seul cumul professionnel reste DA + DE. |
| Plateforme / MINEDU-NC | Espaces système distincts ; pas de cumul avec les rôles d’établissement. |

## 2. Personnalisation des espaces et des rôles dans le compte établissement

### 2.1 Création d’un nouveau compte
- Le Préfet commence par créer le compte établissement : nom, téléphone et mot de passe provisoire.
- Il sélectionne le rôle professionnel de départ (par exemple Enseignant, DA ou DE).
- Dans le bloc « Personnaliser les espaces et les rôles », il peut cocher « Parent » si la personne a des enfants scolarisés dans cette école.
- KING SCHOOL crée une seule identité Auth et lui associe les espaces choisis. Il n’y a pas de deuxième téléphone ou mot de passe Parent. Si Parent est coché avec un rôle professionnel, le compte démarre dans l’espace établissement.

### 2.2 Personnalisation d’un compte existant
- Dans « Plus → Comptes de l’école », le Préfet ouvre la fiche de la personne.
- Il peut cocher ou décocher Parent, puis enregistrer les rôles.
- La modification porte sur l’appartenance de l’école concernée ; elle ne doit pas supprimer les espaces valides attribués par une autre école.
- Toute modification est validée côté serveur et inscrite au journal.

### 2.3 Ce que le Parent ne fait pas lui-même

Le parent ne saisit pas un nombre d’enfants et ne crée pas lui-même des fiches élèves. Le nombre d’enfants affiché est dérivé des liens validés par l’établissement. Il n’existe pas de plafond familial de cinq enfants. Le collaborateur ne peut pas s’auto-attribuer Parent ou un rôle professionnel : seul le Préfet attribue l’espace Parent ; l’utilisateur peut ensuite basculer vers les espaces déjà attribués.

## 3. Rattachement des enfants et espace Parent
- La relation parent-enfant est enregistrée dans student_parents avec l’identifiant du parent, l’élève et l’établissement.
- Le Préfet ou un personnel autorisé rattache l’élève à un compte Parent existant lors de l’inscription ou depuis une procédure de rattachement contrôlée.
- L’accueil Parent affiche tous les enfants liés dans l’établissement actif, avec nom, matricule et classe.
- Les résultats accessibles au Parent sont limités aux bulletins publiés de ses enfants ; les données d’un enfant non lié ou d’une autre école ne doivent pas être retournées.
- Un parent dont les enfants fréquentent plusieurs écoles dispose d’un espace Parent dans chaque établissement autorisé. Il change d’école depuis Mon compte.

> **GARDE-FOU ANTI-USURPATION**
> Un matricule n’est pas un mot de passe ni un jeton de propriété. Connaître le matricule d’un élève ne permet jamais de se rattacher automatiquement à son dossier. Toute demande de rattachement doit être vérifiée par l’école ou par un mécanisme de validation sécurisé, à usage contrôlé et journalisé.

## 4. Changement d’espace (switching)

| Étape | Comportement attendu |
| --- | --- |
| Mon compte | Affiche les espaces réellement attribués, par rôle et par établissement. |
| Choix | Libellés non ambigus : « Parent · École A », « Enseignant · École A », « Parent · École B ». |
| Validation serveur | Le serveur reçoit rôle + établissement et vérifie l’appartenance, le compte actif et l’école active. |
| Contexte actif | La base ne conserve qu’un seul contexte actif dans user_roles ; roles_attribues garde les autres appartenances. |
| Cache et navigation | L’ancien cache de requêtes est annulé/vidé avant ouverture du nouvel espace et de son onglet initial. |
| Audit | Le changement de contexte est inscrit au journal, avec rôle et établissement avant/après. |

## 5. Modèle de données et responsabilités

| Élément | Responsabilité |
| --- | --- |
| profiles | Identité unique : nom, téléphone, état du compte. Relié à un seul utilisateur Auth. |
| roles_attribues | Répertoire des espaces autorisés, une entrée par utilisateur + rôle + établissement. |
| user_roles | Contexte actif utilisé par les politiques RLS et les fonctions métier ; une seule ligne active par compte. |
| student_parents | Relation vérifiée parent - élève - établissement ; source de vérité pour la liste des enfants. |
| RPC de switching | Contrôle serveur du rôle et de l’établissement demandés ; mise à jour de user_roles et journalisation. |

## 6. Exigences de sécurité
- Le navigateur ne peut ni s’octroyer un rôle ni choisir une école sans appartenance active ; le serveur revalide chaque demande.
- Les permissions de deux espaces sont évaluées séparément. L’espace Parent ne donne pas accès aux classes, notes ou outils de l’enseignant/DA/DE.
- Le parent ne voit que les élèves de student_parents pour l’établissement actif.
- La suspension d’un compte ou d’une école, la suppression d’un rôle ou la suppression d’un lien parent-enfant doivent bloquer les requêtes concernées.
- Les réponses et notifications ne doivent pas exposer des détails scolaires aux autres espaces, aux autres écoles ou à des utilisateurs non liés.
- Aucune clé service_role, aucun secret serveur et aucune donnée réelle d’élève ne doivent apparaître dans le navigateur, les fixtures ou les logs.

## 7. Tests d’acceptation

| Test | Résultat attendu | État au 30/12 |
| --- | --- | --- |
| Parent avec cinq enfants | Un seul compte Parent voit cinq élèves liés ; pas de plafond à cinq. | PASS SQL/RPC Lab ; fixtures annulées. |
| Enseignant A vers Parent A | Le même identifiant bascule sans reconnexion ; espaces distincts. | PASS fonction SQL Lab ; UI E2E à faire. |
| Parent A école A vers Parent école B | Le même compte bascule entre les établissements attribués. | PASS fonction SQL Lab ; UI E2E à faire. |
| DA + DE + Parent | Les trois espaces sont attribués ; le professionnel reste actif par défaut. | PASS SQL Lab. |
| Rôle non attribué | Le changement vers un rôle non attribué est refusé. | PASS SQL Lab — refus COMPTE. |
| Retrait de Parent actif | Le Préfet retire Parent ; le contexte actif revient automatiquement au rôle professionnel. | PASS SQL Lab. |
| Switch après révocation | Un ancien espace Parent supprimé ne peut plus être réactivé. | PASS — refus attendu. |
| Gestion inter-écoles | Un Préfet A ne peut pas modifier les rôles d’un compte B. | PASS — refus attendu. |
| RLS des espaces | `roles_attribues` n’expose au compte que ses propres attributions ; aucune écriture directe. | PASS SQL Lab. |
| RPC de gestion | `authenticated` ne peut pas exécuter les RPC de switching/gestion ; appel réservé au serveur privilégié. | PASS SQL Lab. |
| Parent demande un enfant non lié | Aucun dossier ni résultat d’un enfant non rattaché. | Contrôle serveur statique/SQL ; E2E à faire. |
| Bulletin non publié | Le Parent ne reçoit pas le bulletin. | E2E à faire en Preview. |
| Rattachement enfant | Seul l’établissement crée le lien student_parents ; le matricule seul ne suffit pas. | Règle de conception ; E2E de rattachement à faire. |

## 8. État d’implémentation et environnement
- Code synchronisé sur la branche GitHub security/fixes-nonintegrations-2026-12-29 ; PR #6 ouverte en brouillon, non fusionnée.
- Dans Supabase Security Lab (Free), les migrations ajoutent roles_attribues, les valeurs ENUM admin/minedu_admin, matieres.domaine et students.details. La production reste inchangée.
- La recette multi-écoles a utilisé deux écoles et 14 identités synthétiques. Cinq enfants liés à un seul Parent, les switching Enseignant A → Parent B → Parent A, le cumul DA + DE + Parent et le refus d’un rôle non attribué ont été testés dans des transactions annulées ; aucune fixture temporaire ne subsiste. Les tests de révocation, d’accès direct et de privilèges RPC ont eux aussi été exécutés sous transaction puis annulés par ROLLBACK.
- Le code de personnalisation permet maintenant au Préfet d’ajouter/retirer Parent sur un compte professionnel, et le menu Mon compte → Changer d’espace affiche le rôle et l’établissement. Le dashboard Parent présente tous les enfants liés dans l’école active. Le projet Supabase de production movysiygwvockkgxamof demeure inchangé : les valeurs ENUM admin/minedu_admin, roles_attribues, matieres.domaine et students.details y sont toujours absents à la date de contrôle. Pas de migration ni de modification de données ou d’Auth.
- La CI #56 est verte : 14 fichiers de tests, 86 tests réussis, compilation réussie et 22 assets navigateur inspectés sans marqueur server-only. Le Preview Vercel du dépôt privé d’organisation est refusé par la contrainte du plan Hobby. La recette UI/HTTP complète attend un environnement Preview/staging sûr relié au Lab.

## 9. Travaux restant à finaliser
- Parcours d’onboarding d’une identité déjà créée dans une autre école : recherche/demande contrôlée, validation du nouvel établissement et prévention de l’énumération des profils.
- Recette navigateur du formulaire de personnalisation : création compte professionnel + Parent, modification d’un compte existant, retrait Parent et affichage des rôles.
- Recette navigateur du switching : rôle + établissement, navigation, purge du cache, refus d’une école non attribuée.
- Recette E2E Parent : cinq enfants et plus, enfant non lié, résultats publiés/non publiés, présence et justificatifs.
- La révocation du rôle Parent et le refus de réutiliser l’espace révoqué sont validés dans le Lab. Restent : suppression du lien parent-enfant, désactivation du compte et suspension de l’établissement.
- Préparer les migrations versionnées pour les environnements cibles ; production uniquement après sauvegarde, revue, plan de rollback et approbation explicite.

## 10. Références de travail
- GitHub : SCHOOLING-TECHNOLOGIES/King-School, branche security/fixes-nonintegrations-2026-12-29, PR #6.
- docs/DECISION_IDENTITE_MULTI_ESPACES_PARENT_2026-12-30.md.
- docs/tests/RECETTE_IDENTITE_PARENT_SWITCH_2026-12-30.md.
- supabase/migrations/20261230061228_add_admin_and_minedu_app_roles.sql, 20261230061409_school_spaces_parent_prof_and_bulletin_domain.sql et 20261230062000_add_student_details_jsonb.sql.
- docs/ROADMAP_ET_CAHIER_DES_CHARGES_KIN_SCHOOL_V2_1_2026-12-30.md (roadmap synchronisée avec le présent amendement V2.3).

> **STATUT FINAL**
> La spécification fonctionnelle du compte unique, de la personnalisation des espaces, du Parent multi-enfants et du switching est synchronisée dans le code et les documents Markdown. Le Lab a validé les règles SQL essentielles (cinq enfants, switching multi-écoles, révocation et refus inter-écoles) et la CI #56 est verte. Le parcours navigateur/HTTP Parent et le switching UI attendent un Preview relié au Lab. Aucune modification de production n’a été effectuée.