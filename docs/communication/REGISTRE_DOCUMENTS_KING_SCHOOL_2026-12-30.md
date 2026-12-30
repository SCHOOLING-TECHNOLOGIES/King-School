# KING SCHOOL — registre des documents de référence

**Version :** 30 décembre 2026  
**Organisation :** SCHOOLING TECHNOLOGIES  
**État :** trois documents produits et visuellement contrôlés.

## Sources retrouvées
- `KING_SCHOOL_Dossier_Investisseurs_Decembre_2026_corrige.docx` — version investisseurs de décembre 2026.
- `KING_SCHOOL_Cahier_des_Charges_Reprise_Evolution_Full_Stack_V1.docx` — base technique et fonctionnelle.
- `King_School_V11_Demo.html` — démonstration de référence.
- Décisions produit confirmées au 29 décembre 2026 et recette sécurité du 30 décembre 2026.

Aucun fichier nettement identifié comme ancienne « présentation non confidentielle » ou ancien « document sensible » distinct n'a été retrouvé dans la bibliothèque. Ces deux éditions ont donc été reconstruites à partir des sources ci-dessus et des arbitrages récents, sans prétendre qu'il s'agit d'une modification octet à octet des originaux.

## Documents édités

| Document | Usage | Pages | Fichiers de livraison |
|---|---|---:|---|
| Présentation non confidentielle | Écoles, partenaires et institutions | 3 | DOCX + PDF |
| Dossier investisseurs confidentiel | Investisseurs qualifiés, après partage contrôlé | 5 | DOCX + PDF |
| Document sensible interne | Direction / Product Owner, diffusion restreinte | 5 | DOCX + PDF |

Les versions DOCX et PDF sont fournies en pièces téléchargeables dans la conversation ChatGPT du 30 décembre 2026. Elles ne sont pas stockées dans ce dépôt sous forme binaire. Le dossier Library de ChatGPT a refusé les copies à cause de la limite de stockage ; aucun ancien fichier n'a été effacé pour faire de la place.

## Décisions actuelles intégrées
- SaaS payé par l'établissement ; espace Parent inclus et sans abonnement Parent individuel.
- Aucun prélèvement de minerval, de frais scolaires ordinaires ou de contribution numérique par élève par KING SCHOOL.
- Essentielle (1–600 élèves) : 30 USD/trimestre, 55 USD/semestre, 100 USD/an.
- Pro (601–1 200) : 60 USD/trimestre, 115 USD/semestre, 220 USD/an.
- Premium (1 201+) : 120 USD/trimestre, 235 USD/semestre, 460 USD/an.
- Pilote cible : 10 établissements.
- Comptabilité et secrétariat avancés : prestations sur mesure, hors abonnement standard.
- Marché primaire de référence : statistiques 2023–2024, non assimilées à un recensement en temps réel.
- Aucun partenariat, contrat, investissement ou valorisation non confirmé n'est présenté comme acquis.

## Empreintes SHA-256 des livrables

| Fichier | SHA-256 |
|---|---|
| `KING_SCHOOL_Presentation_Non_Confidentielle_2026-12-30.docx` | `6f3286cfa2f358688d06cf0f51bfe12eafd6e07520a858139f55d980fe7523d2` |
| `KING_SCHOOL_Presentation_Non_Confidentielle_2026-12-30.pdf` | `38cfc8058b87ee1efd6469551361e26ad0c8698f1f8de824f1e6bc16c1cb77e2` |
| `KING_SCHOOL_Dossier_Investisseurs_Confidentiel_2026-12-30.docx` | `e2092448bbf1097bd066cdaf903292a82747e33fe6f17a1d92b41fae6a6e18d2` |
| `KING_SCHOOL_Dossier_Investisseurs_Confidentiel_2026-12-30.pdf` | `889e33d1e0c046a4eba41bf26a453f4ed4aaff56880b85bfbe234517865d35a2` |
| `KING_SCHOOL_Document_Sensible_Interne_2026-12-30.docx` | `091044e18539733cdc22b51ad611d942037f1abdac324472c9fbe9e74f26f0e8` |
| `KING_SCHOOL_Document_Sensible_Interne_2026-12-30.pdf` | `bfbbe933d2015e098b44c10d8364a8e1bdac807826c0e4e2cc9d41a5e0432b7f` |

**Règle de diffusion :** ne pas joindre le document sensible interne au dossier destiné aux investisseurs ou partenaires. Le présent registre ne contient pas le texte sensible.


## Addendum fonctionnel et technique — 30 décembre 2026

Le modèle de compte a été précisé après revue du parcours Parent et du switching. La version de référence est maintenant :
- `docs/AMENDEMENT_V2_1_COMPTE_UNIQUE_ESPACES_PARENT_2026-12-30.md` — identité unique, cumul Parent avec un rôle établissement, choix d'espace, rattachement des enfants et critères de sécurité.
- `docs/tests/RECETTE_IDENTITE_PARENT_SWITCH_2026-12-30.md` — résultats des essais transactionnels dans le Supabase Security Lab.
- `docs/propositions-schema/12a_app_role_enum_extend.sql` et `12b_multi_spaces_parent_and_matiere_domain.sql` — proposition de schéma testée dans le Lab, pas en production.
- `docs/ROADMAP_ET_CAHIER_DES_CHARGES_KIN_SCHOOL_V2_0.md` — section Addendum V2.1 ajoutée ; les règles V2.0 non concernées restent applicables.

Les documents investisseurs et la présentation externe restent des livrables distincts. Le document sensible interne reste restreint et ne doit pas être transmis aux nouveaux intervenants non autorisés.


Dernière vérification code au 30/12/2026 : GitHub Actions #50 réussie sur le commit de code `6c7909218478270789b3ff2fc91c7705cca93015` (14 fichiers, 86 tests, build et scan de 22 assets). La PR #6 reste draft/non fusionnée. La recette navigateur Parent/Storage et l'onboarding inter-écoles restent à terminer.
