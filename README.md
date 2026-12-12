# Adjudic

**Détectez les marchés publics (BOAMP & MAPA) gagnables par votre PME, analysez les titulaires de chaque acheteur et générez votre trame de mémoire technique + DC1/DC2 en 3 minutes.**

> Consultez l'[étude de marché complète & le plan 10 000 €/mois en solo](ETUDE_DE_MARCHE_ET_PLAN.md) : analyse des concurrents français 2026 (DoubleTrade, Vecteur Plus, Spigao, Maître AO, Tenderbolt, PublikConnect), positionnement, économie unitaire et stratégie d'acquisition 100 % en ligne.

## Démo en ligne

- **Démo publique (GitHub Pages) :** https://baptm12.github.io/Je-sais-pas-moi/  
  *(Grâce à l'en-tête CORS ouvert de l'API officielle BOAMP / DILA, la version statique interroge elle aussi les vrais appels d'offres publics en temps réel depuis le navigateur, avec sauvegarde locale.)*

## Points forts du produit

1. **Connexion temps réel à l'API officielle BOAMP Open Data v2.1 (DILA)** : extraction profonde des schémas `FNSimple` (MAPA) et `EFORMS` (montant estimé, durée, lots, SIRET acheteur, lien profil acheteur DCE et **pondération des critères d'attribution**).
2. **Score Go / No-Go explicable (0–100)** : confronte chaque appel d'offres à l'ADN de la PME (mots-clés, départements, certifications Qualiopi/RGE/ISO, délai restant et règle de proportionnalité du chiffre d'affaires).
3. **Radar Acheteur (« Qui gagne chez cet acheteur ? »)** : interroge en direct les avis d'attribution BOAMP (`ATTRIBUTION`) de l'organisme public pour révéler les titulaires récurrents et les montants attribués.
4. **Générateur de Mémoire Technique & Fiche DC1/DC2** : rédige un dossier structuré point par point sur les critères pondérés de l'acheteur (via Gemini IA côté serveur, ou via le moteur structuré déterministe intégré sans clé API), éditable et exportable en **Word (`.doc`)**, **PDF A4** et **Markdown**.
5. **Pipeline CRM & Radars sauvegardés** : suivi des candidatures (`Repéré` → `En rédaction` → `Déposé` → `Gagné` / `Perdu`), KPIs de volume ciblé, export CSV, comptes utilisateurs SQLite (essai gratuit 14 jours) et abonnements **Stripe** (mensuel / annuel –20 %).

## Architecture (Node 22, zéro dépendance externe)

| Fichier | Rôle |
|---|---|
| `index.html` / `assets/landing.js` | Landing page B2B : aperçu interactif, comparatif marché, tarifs (49 / 99 / 199 € HT), FAQ, inscription digest |
| `app.html` / `assets/app.js` | Plateforme : recherche BOAMP live, radars sauvegardés, diagnostic Go/No-Go, radar acheteur, éditeur Mémoire Technique & Pipeline CRM |
| `assets/boamp-core.js` | Moteur isomorphe (navigateur + Node) : parseur BOAMP `FNSimple`/`EFORMS`/`ATTRIBUTION`, scoring Go/No-Go et générateur de dossier |
| `account.html` / `assets/account.js` | Authentification (essai 14 j sans CB) et souscription Stripe (Mensuel / Annuel) |
| `legal.html` | Mentions légales LCEN, attribution Licence Ouverte Etalab 2.0 (BOAMP/DILA), CGU/CGV et RGPD |
| `server/server.js` | Serveur HTTP Node 22 : sécurité, sessions `scrypt`, routes `/api/boamp/*`, `/api/dossier/generate`, `/api/pipeline`, `/api/radars`, `/api/admin/stats` |
| `server/boamp.js` | Connecteur serveur BOAMP avec cache SQLite (10 min) et repli hors-ligne |
| `server/ai.js` | Génération enrichie par Gemini (`GEMINI_API_KEY`) avec repli automatique sur `boamp-core` |
| `server/stripe.js` | Stripe Checkout, portail client et vérification HMAC-SHA256 des webhooks |
| `tests/` | Suite de tests unitaires et d'intégration (`npm test`) |

## Lancer en local ou déployer

```bash
cp .env.example .env   # facultatif : GEMINI_API_KEY, STRIPE_*, ADMIN_TOKEN
npm start              # démarre le serveur complet sur http://localhost:3000
npm test               # exécute toute la suite de tests (moteur BOAMP + serveur API)
```

Déploiement production : tout hébergeur Node 22+ avec volume persistant pour SQLite (Railway, Render, Fly.io, VPS).
