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

## Lancer en local

```bash
npm run dev     # http://localhost:5173
npm test        # tests du parseur
```

Pas de build ni de dépendances : on peut aussi déployer le dossier tel quel sur Netlify, Vercel ou GitHub Pages.

## Prochaines étapes

Voir la section 8 du [plan business](BUSINESS_PLAN.md) : auth + base de données, Stripe, parsing par LLM, envoi par email + signature, facture électronique.
