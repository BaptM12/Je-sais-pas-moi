# Devizo

**Les devis d'artisan en 2 minutes, à la voix.** L'artisan dicte son chantier, Devizo chiffre les prestations, applique la bonne TVA, ajoute les mentions légales et produit un PDF prêt à signer.

> Voir le [plan business](BUSINESS_PLAN.md) : marché, modèle de revenus pour viser 1 M€ en 24 mois, acquisition, plan des 90 premiers jours.

## Ce que contient ce MVP

| Fichier | Rôle |
|---|---|
| `index.html` | Landing page : proposition de valeur, tarifs (29 / 49 / 99 € HT), FAQ, liste d'attente |
| `app.html` | L'outil : dictée → lignes de devis → aperçu A4 en direct → PDF |
| `assets/parser.js` | Analyse de la dictée (mots-clés + quantités : « 6 prises », « 18 m2 », « trois points lumineux ») |
| `assets/catalog.js` | Bibliothèque d'une quarantaine de prestations courantes (prix HT indicatifs) |
| `assets/app.js` | Logique de l'éditeur (TVA, totaux, sauvegarde, prix mémorisés, dictée vocale) |
| `tests/` | Tests du parseur (`node --test`) |

**Fonctionnalités** : dictée vocale (Web Speech API, Chrome/Safari), TVA 5,5 / 10 / 20 % ou franchise (art. 293 B), mentions obligatoires et assurance décennale, acompte, numérotation automatique, prix personnalisés mémorisés, devis enregistrés, export PDF via l'impression du navigateur.

Tout tourne dans le navigateur, sans backend : les données restent en `localStorage`.

## Démo en ligne

https://baptm12.github.io/Je-sais-pas-moi/ : version statique (GitHub Pages). L'outil fonctionne en **mode démo** : pas de comptes, les devis restent dans le navigateur.

## Version complète (serveur)

Le serveur `server/` (Node 22, **aucune dépendance**) ajoute :
- **Comptes** : email + mot de passe (scrypt), sessions par cookie HttpOnly, essai gratuit de 14 jours, données (profil, prix, devis) en SQLite.
- **Paiement Stripe** : Checkout pour les formules Solo/Pro/Équipe, portail client, webhook signé qui active ou coupe l'abonnement.
- **Analyse IA de la dictée** : Gemini, avec sortie JSON structurée, qui utilise la bibliothèque de prix de l'artisan. Sans clé ou en cas d'erreur, repli automatique sur le parseur par mots-clés. Réservée aux comptes en essai ou abonnés.

```bash
cp .env.example .env   # puis renseigner les clés (toutes facultatives)
npm start              # http://localhost:3000
npm test               # tests parseur + serveur
```

### Configurer Stripe
1. Créer 3 produits avec un prix mensuel récurrent (29 / 49 / 99 € HT) et copier les `price_...` dans `.env`.
2. Activer le portail client (Paramètres → Billing → Customer portal).
3. Créer un webhook vers `https://votre-domaine/api/stripe/webhook` avec les événements `checkout.session.completed` et `customer.subscription.updated` / `customer.subscription.deleted`, puis copier le `whsec_...`.

### Déployer
Il faut un hébergeur Node avec disque persistant pour SQLite (Render, Railway, Fly.io, un VPS…). Variables : voir `.env.example`. Commande : `npm start`.

## Prochaines étapes

Envoi du devis par email + signature électronique, conversion devis → facture, facture électronique 2027 (voir le [plan business](BUSINESS_PLAN.md)).
