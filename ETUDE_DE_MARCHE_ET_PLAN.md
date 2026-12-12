# Étude de Marché & Plan d'Exécution — Adjudic (Objectif : 10 000 € MRR en Solo, 100 % Remote)

Ce document synthétise l'étude concurrentielle du marché français des logiciels d'appels d'offres publics (fin 2026), l'avantage concurrentiel d'**Adjudic**, et le plan d'acquisition 100 % en ligne pour atteindre **10 000 €/mois de revenus récurrents** à une seule personne.

---

## 1. Le marché français de la commande publique et la douleur des PME

- **Volume annuel :** plus de **400 000 marchés publics** publiés par an en France (~150 à 200 milliards d'euros commandés par l'État, les collectivités, les hôpitaux et les bailleurs, dont des dizaines de milliards en **MAPA** sous les seuils européens).
- **Le paradoxe PME :** le Code de la commande publique protège explicitement les PME (allotissement obligatoire, plafond de chiffre d'affaires exigible limité à **2× le montant estimé du marché** selon l'art. R2142-7 du CCP). Pourtant, la majorité des PME de 5 à 50 salariés n'y répondent pas pour **3 raisons** :
  1. **Bruit de la veille :** les alertes gratuites BOAMP ou historiques envoient 50 avis par jour mal qualifiés.
  2. **Peur du « marché truqué / verrouillé » :** la PME ignore si l'acheteur attribue toujours au même grand groupe ou à des PME locales.
  3. **Mur du Mémoire Technique :** 10 à 18 heures de rédaction pour chaque réponse.

---

## 2. Analyse des concurrents (France, relevés fin 2026)

Le marché actuel est coupé en **deux silos** mal adaptés aux petites PME autonomes :

| Catégorie | Acteurs principaux | Modèle tarifaire (2026) | Forces | Angles morts exploités par Adjudic |
|---|---|---|---|---|
| **1. Géants historiques de la veille** | **DoubleTrade**, **Vecteur Plus**, **Wanao**, **Spigao** (BTP), **France Marchés**, **Klekoon** | **Opaque (« Sur devis »)**, démo commerciale obligatoire, engagement annuel/pluriannuel (~1 800 à 4 500 € HT/an) | Couverture très large (PQR, délibérations, projets privés BTP) | Trop cher et lourd pour une PME de 10 salariés ; pas de rédaction du mémoire technique intégrée en self-service ; friction d'achat maximale. |
| **2. Nouveaux outils de veille self-serve** | **PublikConnect** (0 € / 49 €/mois), **Nukema** (39 à 199 € HT/mois), **TenderWatch** | Prix affichés (39 à 199 €/mois), sans engagement | Transparence tarifaire, radar d'attributions | Centrés sur la détection/veille, mais n'automatisent pas le dossier complet de pré-réponse (Mémoire technique pondéré + DC1/DC2). |
| **3. Outils IA de réponse / RFP** | **Maître AO** (39 / 79 / 199 €/mois au quota), **AO France** (79 / 149 €), **Tenderbolt**, **Explain**, **Optivalue**, **Olra** | Facturation au nombre d'analyses/pages par mois, ou « Sur devis » Enterprise | Analyse profonde d'un ZIP DCE uploadé | **Déconnectés de la veille amont et de l'historique acheteur** : il faut déjà avoir trouvé le marché, téléchargé tout le DCE et consommer un crédit pour savoir si c'est un Go ou un No-Go. |

---

## 3. L'avantage concurrentiel d'Adjudic (la chaîne complète en 3 minutes)

Adjudic réunit **en self-service transparent (49 / 99 / 199 € HT/mois)** les 3 étapes critiques avant même que le dirigeant n'y consacre sa journée :

1. **Extraction profonde du JSON BOAMP & filtre MAPA PME :** lit directement dans les schémas `FNSimple` et `EFORMS` de la DILA les données que les alertes mail classiques ignorent (budget estimé, durée, lots, SIRET acheteur, lien direct DCE et **pondération exacte des critères** Prix / Valeur technique / RSE).
2. **Score Go/No-Go calibré sur l'ADN financier de la PME + Radar des Titulaires :** vérifie instantanément la proportionnalité du marché face au CA de l'entreprise et interroge en direct les avis d'attribution BOAMP (`nature='ATTRIBUTION'`) de cet acheteur pour afficher qui gagne réellement chez lui et à quel prix moyen.
3. **Pré-réponse immédiate (Mémoire Technique pondéré + Fiche DC1/DC2 + Question acheteur) :** génère en un clic un dossier structuré exactement sur le barème de l'acheteur (ex. 55 % technique / 15 % RSE), pré-rempli avec les vraies références et certifications de la PME, exportable en **Word (`.doc`)**, **PDF A4** ou **Markdown**.

---

## 4. Économie unitaire : comment atteindre 10 000 €/mois en Solo

Grille tarifaire : **Veille 49 € HT**, **Croissance PME 99 € HT** (offre cœur), **Cabinet 199 € HT** (–20 % en annuel).  
Avec un panier moyen (ARPU) autour de **95 € HT/mois** :

| Jalon | Clients actifs | MRR (Revenu mensuel) | Coûts d'infra + API IA | Marge brute avant impôts | Charge support estimée |
|---|---:|---:|---:|---:|---|
| **Mois 3** (Validation) | 15 PME | ~1 425 € | ~40 € | > 95 % | ~1 h / semaine |
| **Mois 6** (Traction) | 40 PME | ~3 800 € | ~90 € | > 95 % | ~2 h / semaine |
| **Mois 12** (Autonomie) | 75 PME | ~7 125 € | ~160 € | > 95 % | ~3–4 h / semaine |
| **Mois 15–18** (Cible) | **105 PME** | **~10 000 € / mois** | **~220 €** | **~97 %** | **~5 h / semaine (1 personne)** |

**Pourquoi ce modèle est idéal en solo (« paresse intelligente ») :**
- **Coût matière nul :** la donnée BOAMP Open Data (DILA) est **100 % gratuite, publique et légale** (Licence Ouverte Etalab 2.0, quota 2 millions de requêtes/jour).
- **ROI client évident :** un seul MAPA remporté rapporte entre **25 000 € et 180 000 € HT** à la PME. Un abonnement à 99 €/mois représente moins de 1 200 €/an — le churn des clients qui répondent régulièrement est très bas.
- **Zéro support critique à la minute :** contrairement à la facturation quotidienne d'un artisan, la veille marchés publics est asynchrone.

---

## 5. Acquisition 100 % en ligne (Zéro appel à froid, Zéro démarchage terrain)

Trois moteurs automatisables derrière un écran :

1. **Outbound automatisé ultra-pertinent basé sur l'Open Data (Le levier n°1) :**
   - Les avis d'attribution BOAMP (`ATTRIBUTION`) publient chaque jour le nom des PME qui ont déjà répondu et gagné un marché public il y a 6 à 36 mois.
   - Ces entreprises **savent déjà** répondre aux marchés publics et cherchent activement les prochains.
   - Envoi automatisé d'un email personnalisé : *« Bonjour, j'ai vu qu'un nouveau MAPA [Objet] vient de sortir dans le département [XX] (pondération technique 60 %) — voici votre score Go/No-Go et les derniers attributaires de cet acheteur sur Adjudic. »* → taux d'ouverture et d'inscription imbattables, car l'information a une valeur commerciale immédiate.
2. **SEO Programmatique à forte intention :**
   - Générer automatiquement des pages publiques indexables alimentées par l'API BOAMP :
     - `/appels-offres/[secteur]-[departement]` *(ex. « Appels d'offres informatique Rhône (69) — MAPA ouverts »)*
     - `/acheteur/[slug-acheteur]` *(ex. « Marchés publics et titulaires de la Métropole de Lyon »)*
   - Chaque page affiche les marchés réels du jour et convertit le visiteur vers « Voir le score Go/No-Go et générer le mémoire technique ».
3. **Partenariats Consultants Marchés Publics & Formateurs Qualiopi (Formule Cabinet 199 €) :**
   - Des centaines de consultants indépendants accompagnent les PME aux appels d'offres : leur offrir 25 % de commission récurrente affiliée ou la formule Cabinet marque blanche.

---

## 6. Prochaines évolutions à forte valeur (Post-Lancement)

1. **Alertes email automatiques quotidiennes / hebdomadaires (Cron + Resend/Brevo)** : envoyer chaque matin à 7h30 les nouveaux avis BOAMP dont le score Go/No-Go dépasse `70/100` pour chacun des radars sauvegardés de l'abonné.
2. **Import et lecture directe du PDF RC / CCTP** : permettre à l'utilisateur de glisser le PDF du Règlement de la Consultation téléchargé sur le profil acheteur pour affiner le plafond de pages et les sous-critères exacts du mémoire technique.
3. **Radar de renouvellement (« Marchés qui arrivent à échéance dans 6 mois »)** : croiser la date d'attribution + la durée des marchés vieux de 3 ans pour alerter la PME *avant* même la republication de l'appel d'offres.
4. **Extension TED (Union Européenne) & Profils Acheteurs régionaux (DECP data.gouv.fr)** pour couvrir les petits MAPA < 40 000 € non publiés au BOAMP.
