# Devizo : plan pour viser 1 M€ de chiffre d'affaires en 24 mois

> **Avertissement honnête.** Aucun plan ne garantit 1 M€. Ce document montre *ce qu'il faut qu'il se passe* pour y arriver, avec des hypothèses explicites que tu dois valider (ou invalider) vite et à moindre coût. Et 1 M€ de chiffre d'affaires, ce n'est pas 1 M€ dans ta poche : il faut retirer les charges, les salaires et les impôts.

## 1. L'idée en une phrase

**Devizo permet à un artisan du bâtiment de dicter un chantier et d'envoyer un devis conforme en moins de 2 minutes, depuis son téléphone.**

## 2. Pourquoi ce marché, pourquoi maintenant

| Facteur | Détail |
|---|---|
| **Gros marché, mal équipé** | Il y a plusieurs centaines de milliers d'entreprises artisanales du bâtiment en France. Beaucoup font encore leurs devis sur Word, Excel ou papier. |
| **Douleur réelle** | Les devis se font le soir, ne sont pas payés, et un devis envoyé en retard fait perdre le chantier. |
| **Obligation légale = déclencheur d'achat** | **Facture électronique** : toutes les entreprises doivent pouvoir *recevoir* des e-factures dès le **1er septembre 2026**, et les TPE/PME devront en *émettre* à partir du **1er septembre 2027**. Des centaines de milliers d'artisans vont devoir changer d'outil. C'est la fenêtre. |
| **Paiement récurrent** | C'est un outil qu'on utilise chaque semaine. Une fois que l'artisan y a sa bibliothèque de prix et ses clients, il en change rarement. |
| **L'IA vocale est enfin prête** | La dictée et les LLM rendent possible un parcours « je parle → devis prêt » qui n'existait pas il y a 3 ans. |

**Concurrents** : Obat, Tolteck, Batappli, Henrri, Axonaut, etc. Le marché est validé, mais il n'est pas verrouillé. **Notre angle** : le plus rapide du marché (voix d'abord, sur mobile), tout simple, et prêt pour 2027.

## 3. Le calcul : à quoi ressemble 1 M€

Grille tarifaire : **Solo 29 €**, **Pro 49 €**, **Équipe 99 €** HT/mois. Avec un mix réaliste (beaucoup de Pro, quelques Équipe, des annuels remisés), on vise un **revenu moyen par client (ARPU) d'environ 45 € HT/mois**.

Hypothèses du modèle : 3 % de clients qui partent chaque mois (churn), et une acquisition qui passe de **20 nouveaux clients payants/mois** au début à **~230/mois** au mois 24.

| Mois | Nouveaux clients / mois | Clients actifs | Revenu mensuel récurrent (MRR) | CA cumulé |
|---:|---:|---:|---:|---:|
| 3 | 38 | 85 | 3 800 € | 7 k€ |
| 6 | 65 | 241 | 10 800 € | 32 k€ |
| 12 | 119 | 743 | 33 400 € | 171 k€ |
| 18 | 173 | 1 461 | 65 700 € | 480 k€ |
| 24 | 227 | **~2 360** | **~106 000 €** | **≈ 1,0 M€** |

**À retenir** :
- 2 360 clients, c'est **moins de 1 %** des artisans du bâtiment. C'est ambitieux, mais pas absurde.
- Le cumul est lent au début : **la moitié du million arrive dans les 6 derniers mois.** Il faut tenir.
- Le levier n°1, c'est **l'acquisition**, pas le code. À 29 € d'ARPU au lieu de 45 €, on termine à ~650 k€.
- Les leviers suivants sont le **churn** (passer de 3 % à 2 % ajoute environ +6 % de CA sur 2 ans, et beaucoup plus ensuite) et l'**upsell** (signature électronique, e-facture, paiement en ligne avec commission).

## 4. Comment trouver les clients (go-to-market)

Par ordre de priorité, du moins cher au plus cher :

1. **Sur le terrain (mois 0 à 3).** Aller à 7 h aux comptoirs pros (Point P, Cedeo, Brico Dépôt Pro…) et montrer le devis généré en 30 secondes sur ton téléphone. Objectif : 30 conversations par semaine.
2. **Groupes Facebook et forums d'artisans.** Poster des démos vidéo courtes, avant/après, sans faire de pub agressive.
3. **TikTok, YouTube Shorts, Reels.** Un format récurrent du type « Je fais le devis d'un plombier en 45 s ».
4. **SEO programmatique.** Une page « Modèle de devis [métier] gratuit » pour chaque métier, qui mène vers l'outil. Ce sont des recherches fréquentes et l'intention d'achat est forte.
5. **Parrainage.** 1 mois offert au parrain et au filleul : les artisans se parlent beaucoup entre eux.
6. **Experts-comptables.** Ils recommandent des outils à des dizaines d'artisans chacun. Leur verser une commission récurrente.
7. **Google Ads** sur « logiciel devis artisan », une fois que la conversion de l'essai en client payant est prouvée.

**Objectifs unitaires** : coût d'acquisition < 150 €, conversion essai → payant > 15 %, churn < 3 %/mois.

## 5. Plan des 90 premiers jours

| Semaines | Objectif | Livrable / critère |
|---|---|---|
| 1–2 | **Valider la douleur** | 30 artisans interviewés, démo du MVP (ce repo). Question clé : *« Tu paierais 29 €/mois pour ça dès demain ? »* |
| 3–6 | **Produit vendable** | Comptes utilisateurs, base de données, paiement Stripe, envoi du devis par email, conversion devis → facture, analyse de la dictée par LLM côté serveur |
| 7–10 | **Premiers payants** | 10 clients payants (même à prix réduit) |
| 11–13 | **Répétabilité** | 50 clients payants, un canal d'acquisition qui marche et qui est mesuré |

**Critère d'arrêt** : si après 90 jours d'efforts réels il y a **moins de 10 clients payants**, on change d'angle (autre métier, autre douleur) plutôt que de s'acharner.

## 6. Budget de démarrage (bootstrap)

| Poste | Coût mensuel estimé |
|---|---|
| Hébergement + base de données (Vercel / Supabase) | 0 à 50 € |
| API LLM + reconnaissance vocale | 20 à 200 € (selon l'usage) |
| Plateforme agréée e-facture (partenaire API) | variable, par facture |
| Nom de domaine, email, outils | ~30 € |
| **Total au départ** | **< 300 €/mois** |

Le vrai coût, c'est **ton temps**, surtout pour la vente.

## 7. Risques principaux

- **Distribution** : les artisans sont difficiles à joindre en ligne. C'est pour ça que le terrain passe en premier.
- **Concurrence** : les acteurs existants peuvent ajouter la dictée. Notre avance doit venir de la vitesse, du prix et de la proximité avec les clients.
- **Conformité e-facture** : il faut s'appuyer sur une Plateforme Agréée (PA) partenaire plutôt que de devenir PA soi-même.
- **Responsabilité** : le taux de TVA et le contenu du devis restent sous la responsabilité de l'artisan. Il faut l'écrire dans les CGU.

## 8. Prochaines étapes techniques (après validation)

1. Backend : Supabase (auth + Postgres) ou Next.js + Prisma.
2. Paiement : Stripe Billing (essai de 14 jours, mensuel ou annuel).
3. Remplacer le parseur par mots-clés par un LLM (avec le parseur actuel en solution de secours).
4. Envoi du devis par email avec lien de signature électronique.
5. Conversion devis → facture, puis intégration d'une Plateforme Agréée pour l'e-facture 2027.
6. Brancher la liste d'attente de la landing page (Tally, Brevo ou Supabase).
