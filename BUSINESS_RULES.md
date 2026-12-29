# Règles métier — KIN SCHOOL

Ce fichier suit le Cahier des charges développeur V2.0 du 28 décembre 2026. Les décisions du Product Owner consignées dans `docs/DECISIONS_PRODUIT_VERBALES_2026-12-29.md` constituent un amendement daté qui remplace les clauses expressément désignées, notamment l'exclusion des abonnements SaaS d'établissement. Les règles d'exclusion des frais scolaires ordinaires et de l'ancien Pass Parent restent en vigueur.

## Produit et accès

- KING SCHOOL est une plateforme de gestion scolaire pour les écoles de la RDC, avec des espaces séparés pour établissement, parent, plateforme et MINEDU-NC.
- Toutes les données d’établissement sont isolées par école via Supabase RLS. Les autorisations sont contrôlées côté serveur et les informations nominatives ne sont jamais accessibles au portail MINEDU-NC.
- Le compte parent est en lecture seule pour les données validées et publiées de ses propres enfants liés : bulletins, présences clôturées, conduite, devoirs, communications et statut de contribution.
- Le rôle MINEDU-NC est `minedu_admin`. Il accède uniquement à des statistiques institutionnelles agrégées, sans données nominatives ni bancaires.
- Le seul cumul de rôles autorisé est Directeur administratif (`admin`) et Direction des études (`direction`). Un seul rôle attribué est actif à la fois. Parent, Préfet, Plateforme et Ministère restent des espaces distincts.
- Une note absente reste `NULL`, jamais zéro. Les notes et bulletins ne sont publiés qu’après validation requise.
- Les incidents comptent après validation par le rôle autorisé. Toute action sensible écrit auteur, action et valeurs avant/après dans un journal append-only.

## Modèle économique et paiements

- KING SCHOOL ne gère pas et n’encaisse pas les frais scolaires ordinaires. La caisse scolaire, les soldes et les reçus de minerval sont hors périmètre; `SCHOOL_FEES_ENABLED=false`.
- Abonnements SaaS d'établissement : amendement Product Owner du 29/12/2026. Formule selon effectif : Essentielle jusqu'à 600 élèves (30 USD/trimestre ou 100 USD/an); Pro de 601 à 1 200 élèves (60 USD/trimestre ou 220 USD/an); Premium à partir de 1 201 élèves (120 USD/trimestre ou 460 USD/an). Message commercial annuel validé : « Payez l'année à l'avance et économisez 20 USD par rapport à quatre paiements trimestriels »; l'écart est exactement de 20 USD pour chaque formule. Une modalité semestrielle à 60 USD/semestre ou 100 USD/an a été évoquée; son rattachement aux tranches d'effectif reste à préciser. Piste mensuelle non validée : 60 USD/mois sous 1 200 élèves, 70 USD/mois au-dessus; anciens 25/50/100 USD/mois historiques. Ne pas afficher/activer le mensuel avant arbitrage. Quotas et services différenciants restent à définir. L'établissement est le payeur; le Préfet et le DA peuvent déclarer/payer; les parents ne paient pas l'abonnement de l'école. La validation bancaire et l'activation restent séparées; aucune transaction fictive ni intégration réelle sans validation.
- La contribution numérique est de 5 USD par élève et par année scolaire, rattachée à une référence unique non devinable associée à l’élève, à l’école et à l’année.
- La répartition annuelle est de 3 USD pour SCHOOLING TECHNOLOGIES, 1 USD pour EquityBCDC et 1 USD pour l’école concernée. Les versements annuels, semestriels ou trimestriels doivent conserver exactement ces totaux, avec des arrondis déterministes au centime.
- Le pilote est gratuit pour dix établissements privés agréés volontaires. Les statuts d’école prévus sont `pilot`, `active` et `suspended`; aucune contribution ne bloque les données scolaires existantes.
- EquityBCDC est le partenaire bancaire cible du cahier des charges. L’adaptateur reste en Sandbox derrière un indicateur désactivé tant que la convention et la documentation API ne sont pas validées.
- Une capture d’écran ou une déclaration ne confirme jamais un paiement. Seul un webhook bancaire signé ou un rapprochement bancaire validé côté serveur peut marquer une transaction payée.
- Les transactions sont idempotentes par identifiant bancaire. Le registre d’allocation est immuable; une correction s’effectue par contrepassation auditée, jamais par modification silencieuse.

## Données, fonctionnement et sécurité

- Les clés secrètes restent côté serveur et ne sont jamais commitées.
- Les fichiers élèves sont privés et les accès inter-écoles sont refusés par RLS.
- Le travail hors ligne suit une file locale idempotente; les durées, effacements et règles d’envoi doivent correspondre à la V2.0, qui n’impose pas une purge après une heure.
- Toute action dans l’interface montre clairement son succès ou son erreur.
- Les demandes de migration Supabase sont vérifiées sur la base connectée avant toute application; aucune proposition SQL n’est une preuve d’application distante.
