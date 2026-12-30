# KING SCHOOL — Recette de cloisonnement des bulletins Parent (Supabase Lab)

**Date :** 30 décembre 2026  
**Projet testé :** \`King School Security Lab\` — \`rwlauafxswyuxwortzeo\`  
**Base de production :** non utilisée pour les écritures ; aucun changement appliqué.

## 1. Objet

Vérifier les garde-fous utilisés par \`listerBulletinsPubliesParent\` :

- le compte doit être dans l'espace Parent actif et rattaché à une école ;
- les élèves candidats proviennent de \`student_parents\` pour le Parent et l'école actifs ;
- les fiches élèves sont relues avec le filtre de l'école active et la liste des identifiants liés ;
- seules les périodes de l'année scolaire active avec \`publiee = true\` sont calculées ;
- le résultat ne renvoie que la ligne de chaque enfant rattaché, jamais la liste de la classe entière.

Le code concerné est dans \`src/lib/resultats.functions.ts\`. Les requêtes de cette fonction utilisent le client serveur \`supabaseAdmin\` après \`requireSupabaseAuth\` et \`chargerActeur\`; les contrôles d'identité, du rôle et de l'établissement précèdent les lectures privilégiées.

## 2. Sonde RLS en tant que Parent authentifié

Une transaction SQL de lecture a simulé un JWT d'un Parent synthétique de l'école A, puis a exécuté les requêtes sous le rôle Postgres \`authenticated\`.

| Contrôle | Résultat |
| --- | ---: |
| Identité \`auth.uid()\` présente | PASS |
| Rôle Parent actif confirmé | PASS |
| Établissement actif présent | PASS |
| Liens \`student_parents\` propres au Parent visibles | 1 |
| Liens appartenant à d'autres Parents visibles | 0 |
| Lignes de \`students\` directement visibles par le Parent | 0 |
| Périodes scolaires directement visibles par le Parent | 0 |

Le refus de lecture directe sur \`students\` et \`periodes_scolaires\` est intentionnel : le Parent passe par les fonctions serveur authentifiées qui appliquent les filtres d'appartenance et de publication. Aucune policy RLS globale pour le Parent n'a été ajoutée.

## 3. Test transactionnel de cloisonnement Parent / élève / période

Dans une transaction annulée :

1. Six fiches élèves synthétiques ont été créées dans l'école du Parent.
2. Cinq fiches ont été rattachées au Parent via \`student_parents\`.
3. Une sixième fiche a volontairement été laissée sans lien Parent.
4. Une période non publiée a été créée dans l'année scolaire active ; une période publiée existait déjà.

Résultats du filtre équivalent à celui de la fonction serveur :

| Vérification | Résultat |
| --- | ---: |
| Élèves synthétiques créés | 6 |
| Élèves synthétiques liés | 5 |
| Élève synthétique non lié | 1 |
| Enfants distincts effectivement liés dans l'école active | 6 (1 préexistant + 5 temporaires) |
| Périodes publiées de l'année active | 1 |
| Périodes non publiées de l'année active | 1 |
| Combinaisons enfant × période publiées candidates | 6 |
| Combinaisons enfant × période non publiée exclues | 6 |
| Liens d'un autre établissement pris dans le périmètre Parent | 0 |

Le résultat confirme que l'identifiant de l'élève seul ne suffit pas : la liste est d'abord construite depuis les liens Parent/élève de l'école active. La période non publiée n'entre pas dans la sélection serveur (\`eq("publiee", true)\`).

**Limite de ce test :** il reproduit les filtres SQL de la fonction et n'exécute pas le handler TanStack par HTTP avec une session utilisateur réelle. Le Lab avait zéro ligne dans \`notes\` au départ ; ce test valide le périmètre d'accès et de publication, pas le calcul d'une moyenne ou d'un rang sur des notes réelles.

## 4. Vérification du rollback

Après \`ROLLBACK\`, les compteurs du Lab sont revenus à leur état initial :

| Objet | Après rollback |
| --- | ---: |
| Élèves temporaires avec \`details.lab_parent_test\` | 0 |
| Élèves au total | 2 |
| Liens \`student_parents\` au total | 2 |
| Périodes scolaires au total | 2 |
| Rôles attribués au total | 14 |

Aucune donnée réelle ou fixture temporaire n'a été conservée.

## 5. Revue des deux alertes « RLS enabled, no policy »

Le linter signale dans le Lab :

- \`public.student_counters\` ;
- \`public.ks3_flexmobile_webhook_receipts\`.

La revue des privilèges confirme pour les deux tables :

- RLS activée ;
- aucune policy ;
- aucun privilège \`SELECT/INSERT/UPDATE/DELETE/TRUNCATE\` pour \`anon\` ou \`authenticated\` ;
- privilèges réservés à \`service_role\`.

Ce sont des tables internes utilisées côté serveur, pas des tables exposées à l'espace Parent. L'alerte du linter est conservée comme information de revue ; aucune policy permissive n'a été ajoutée pour la faire disparaître.

Le contrôle de privilèges complémentaire confirme également que \`anon\` et \`authenticated\` ne peuvent pas exécuter les RPC \`choisir_role_actif\` et \`definir_roles_compte\`, et que \`authenticated\` ne peut pas écrire directement dans \`roles_attribues\`.

## 6. État de sécurité et suites

- Supabase Security Lab : actif, migrations de recette appliquées ; tests ci-dessus exécutés et rollbackés.
- Production : aucune migration, écriture, modification Auth ou Storage effectuée.
- Alerte Auth restante dans le Lab : **Leaked Password Protection Disabled**. Elle doit être activée/confirmée dans les paramètres Auth du projet ; aucun changement de configuration Auth n'a été fait pendant cette recette.
- Tests encore nécessaires : véritable appel HTTP authentifié de \`listerBulletinsPubliesParent\`, comparaison du contenu des bulletins publiés avec des notes synthétiques, vérification de refus d'un élève non lié, et recette Storage sur les handlers serveur.

Cette recette SQL ne vaut pas validation E2E navigateur/API et n'autorise ni merge ni déploiement production.
