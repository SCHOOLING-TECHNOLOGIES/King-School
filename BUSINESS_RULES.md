# Règles métier — KING SCHOOL

Référence commerciale et produit : décisions du Product Owner du 29 décembre 2026, consignées dans `docs/DECISIONS_PRODUIT_SAAS_PILOTE_2026-12-29.md`. Ce document amende le cahier V2.0 pour le modèle économique, les paiements et le périmètre custom. Les autres règles scolaires V2.0 restent applicables.

## Produit et accès
- KING SCHOOL est une plateforme de gestion scolaire multi-établissements pour la RDC.
- Toutes les données d'un établissement sont isolées via Supabase RLS et les autorisations sont revérifiées côté serveur.
- Le compte Parent est inclus dans l'abonnement de l'établissement et n'achète aucun abonnement KING SCHOOL. Il ne consulte que les informations publiées de ses enfants liés.
- Les rôles restent distincts ; un seul contexte actif à la fois. Seul DA (`admin`) + DE (`direction`) est cumulable dans un même établissement selon la V2.
- Une note absente reste `NULL`, jamais zéro. Les notes et bulletins sont publiés après validation requise.
- Les incidents comptent après validation par le rôle habilité.
- Toute action sensible écrit l'auteur, l'action et les valeurs avant/après dans un journal append-only.
- Les journaux globaux restent protégés ; une école ne voit que son propre journal selon ses permissions, et un enseignant uniquement les événements autorisés relatifs à son activité.

## Modèle économique et abonnements SaaS
- L'établissement scolaire est le client contractuel et le payeur de l'abonnement SaaS.
- Formules et tarifs nets de SCHOOLING TECHNOLOGIES :

| Formule | Effectif de référence | Trimestre | Semestre | Année |
|---|---:|---:|---:|---:|
| Essentielle | 1–600 | 30 USD | 55 USD | 100 USD |
| Pro | 601–1 200 | 60 USD | 115 USD | 220 USD |
| Premium | 1 201+ | 120 USD | 235 USD | 460 USD |

- Périodicités autorisées : 3, 6 ou 12 mois. Aucun abonnement mensuel au lancement.
- L'annuel économise 20 USD face à quatre paiements trimestriels et 10 USD face à deux paiements semestriels.
- Les frais OPT Gateway sont ajoutés au total payé par l'établissement afin que SCHOOLING TECHNOLOGIES reçoive le montant de base net. Le barème et la formule doivent être fondés sur le contrat marchand, pas sur un pourcentage inventé.
- Aucun prix, plan, période ou statut envoyé par le navigateur n'est une autorité. Le serveur calcule et vérifie.
- Aucun changement de prix en cours de période. Effectif actif vérifié à l'échéance. Une tolérance de croissance de 10 % pour un client déjà abonné peut autoriser un renouvellement de grâce d'une période ; au-delà, passage à la tranche supérieure au prochain renouvellement. Règle à paramétrer et revoir pendant le pilote.
- Un statut impayé ne bloque pas automatiquement notes, bulletins ou données scolaires existantes.
- Une participation parentale plafonnée à 5 USD peut être négociée individuellement avec certains promoteurs pilotes. Elle est définie et perçue par l'établissement, pas par KING SCHOOL ; période, assiette, consentement et base contractuelle restent à valider. Aucun écran, débit ou automatisation avant validation.
- Le pilote n'institue pas un plan gratuit général. Conditions et remises éventuelles sont fixées avec chaque promoteur pilote.

## Hors périmètre standard
- Aucun encaissement de minerval, frais scolaires ordinaires, solde de caisse ou reçu de scolarité ; `SCHOOL_FEES_ENABLED=false`.
- La contribution numérique par élève (anciennement 5 USD/élève/an avec EquityBCDC) est abandonnée et ne doit pas être implémentée.
- La comptabilité générale et le secrétariat avancé sont proposés sur mesure, sur demande et contrat distinct. Données financières isolées, droits réservés au promoteur/DA explicitement autorisés. Pas d'accès enseignant/parent par défaut.
- Les services personnalisés et la formation supplémentaire après le pilote peuvent devenir facturables après une décision séparée.

## Fonctionnalités standard
- Le socle scolaire est commun aux trois formules : élèves, inscriptions, classes, notes, bulletins PDF haute qualité, présences, discipline, emploi du temps, portail Parent, messagerie, statistiques de base, import/export Excel/CSV.
- Import CSV/XLSX avec prévisualisation, mapping, validation, détection doublons, compte rendu d'erreurs avant import atomique.
- Responsive mobile-first ; le hors-ligne n'est annoncé comme disponible qu'après recette des opérations et de la synchronisation.
- Essentielle = gestion quotidienne et rapports standards ; Pro = rapports avancés, indicateurs opérationnels, alertes d'exception et permissions plus granulaires ; Premium = pilotage promoteur/multi-écoles consolidé, indicateurs stratégiques, permissions personnalisées et support prioritaire.
- Les limites de chaque fonction doivent être précisées dans les critères d'acceptation ; aucun module scolaire essentiel ne doit être artificiellement retiré des petites formules.

## Intelligence artificielle
- Passerelle IA : OmniRoute, appels exclusivement côté serveur.
- Modèles candidats : Mistral Large 4 (assistant pédagogique principal), Gemini 3.1 Flash-Lite (tâches rapides et structurées), DeepSeek V4 Pro (analyses complexes/fallback). Les IDs exacts sont confirmés dans le catalogue OmniRoute avant implémentation.
- Usage commercial généreux, sans compteur/quota restrictif affiché au lancement ; garde-fous internes de fair use, rate limits, suivi tokens/coûts par établissement, détection d'abus et alertes.
- Un agent logique par établissement. RAG et outils sont filtrés selon école, rôle actif et relation Parent-enfant. L'IA ne publie ni ne valide directement notes, bulletins, présences, sanctions ou paiements.
- Minimiser les données personnelles de mineurs dans les prompts et les journaux.

## Paiements — OPT Gateway
- OPT Gateway est réservé au paiement des abonnements SaaS d'établissement.
- Checkout créé côté serveur ; montant calculé côté serveur ; frais prestataire ajoutés au payeur.
- Webhook signé vérifié conformément à la documentation officielle OPT Gateway ; montant, devise, référence, établissement et événement contrôlés ; traitement idempotent.
- Retour navigateur, capture d'écran ou déclaration ne confirme jamais un paiement.
- Mode test jusqu'au marchand, aux secrets, à la signature et au Go explicite ; aucun secret dans le navigateur ou Git.

## Sécurité et données
- Les secrets restent côté serveur, jamais dans Git ni dans le bundle client.
- Les fichiers élèves sont privés et les accès inter-écoles refusés.
- Sauvegardes, restauration, export des données et permissions doivent être recettés.
- Aucun compte, élève, abonnement ou paiement fictif dans Supabase production.
