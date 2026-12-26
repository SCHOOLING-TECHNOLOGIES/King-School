# Propositions d'évolution de la base

Ces sept fichiers ne sont **pas appliqués à Supabase**. Ils ont été testés sur une base PostgreSQL locale, avec les vraies migrations et les vraies règles d'accès du projet. Le code de l'application en dépend : la base doit être mise à jour avant la publication de cette version.

## Ordre d'application

Le suivi des migrations en ligne ne contient pas `0004_finances`, `0005_convocations` ni `0006_horaires`, et leurs tables sont absentes de la base en ligne.

1. Faire une sauvegarde de la base en ligne.
2. Vérifier que les tables de `0004` à `0006` sont toujours absentes, puis appliquer ces trois migrations dans l'ordre.
3. Appliquer `01_valeurs_roles.sql` **seule** : PostgreSQL refuse d'utiliser une valeur d'énumération dans la transaction qui la crée.
4. Appliquer `02`, `03`, `04`, `05`, `06`, puis `07`, chacune dans sa propre transaction.
5. Régénérer les types Supabase, puis déployer `flexmobile-webhook`.
6. Refaire les essais d'accès avec un compte par rôle et deux écoles.

| Fichier | Effet |
|---|---|
| `01_valeurs_roles.sql` | Rôles `admin` (Directeur administratif) et `ministere` |
| `02_roles_cumules.sql` | Rôles attribués, choix du rôle actif, journal |
| `03_espace_ministere.sql` | Totaux anonymes, groupes de moins de 5 élèves masqués |
| `04_abonnements_v51.sql` | Offres V5.1, plafonds, traitement unique d'un paiement confirmé |
| `05_donnees_personnelles.sql` | Adresse, naissance et sexe illisibles en accès direct |
| `06_inscriptions_en_ligne.sql` | Demandes d'inscription sans compte, code de résultats, essais limités |
| `07_dossier_et_bulletin.sql` | Dossier complet, photo et PDF dans un espace privé, colonnes et réglages du bulletin |

## Choix à valider par l'équipe

- **Un seul rôle actif.** `user_roles` garde une ligne par compte, le rôle actif ; `roles_attribues` contient tous les rôles possibles. Ce n'est pas l'unicité `(user_id, etablissement_id, role)` demandée dans `LOVABLE_PHASE1_2_SCHEMA_REQUEST.md`. L'avantage : toutes les règles d'accès existantes restent valables et une personne en Caisse ne lit jamais les notes, même si elle est aussi professeur.
- **Matricule donné à l'acceptation**, pas à l'envoi du formulaire : une fausse demande ne consomme pas de numéro et ne compte pas dans les quotas.
- **Résultats sans compte** : le matricule se devine, un code personnel est donc exigé en plus. Seule son empreinte est gardée. Cette page rend les notes publiées aux familles, alors que l'espace Parent ne les montre plus depuis la migration du 14 décembre : les deux doivent être alignés.
- **Les deux services sont fermés par défaut** ; le Préfet les ouvre dans l'onglet Inscriptions.
- **Durée de conservation des demandes refusées** : à fixer. Rien ne les efface aujourd'hui.
- **Modèle du bulletin** : présentation relevée sur des bulletins publiés en ligne, pas sur un modèle officiel. À comparer au formulaire remis par la sous-division avant tout usage. Le numéro d'identification et le sceau restent vides.
- **Semestres au secondaire** : le calendrier de l'application compte trois trimestres. Au secondaire, la période du bulletin est donc choisie pour chaque évaluation ; les anciennes sont à classer par le Préfet.
- **Deux calculs coexistent** : la moyenne sur 20 par trimestre (écran Notes, page Résultat) et les points du bulletin. Leurs places peuvent différer, car le bulletin compte l'examen double.
- **Données de santé** : facultatives, lues seulement par le Préfet, la Direction et le Directeur administratif. Durée de conservation à fixer.
- **Le Préfet n'est pas cumulable** : son rôle donne déjà un accès large.
- **Un employé qui est aussi parent** a besoin d'un second numéro, car un numéro correspond à un seul compte.
- **Durée hors ligne d'une heure**, conforme à la demande de schéma ; `BUSINESS_RULES.md` ne fixait pas de durée.
- **Facturation mensuelle ou annuelle**, conforme aux tarifs V5.1 ; `PHASE4-STATUS-2026-12-13.md` parle de trimestre.
- **Format des notifications FlexPay** : provisoire dans `flexmobile-webhook`, à ajuster à la documentation du fournisseur.
