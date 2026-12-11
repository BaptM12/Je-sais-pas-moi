# Audit complet & Étude de marché — Devizo (Décembre 2026)

Ce document synthétise l'audit à 360° du produit (4 points de vue), la comparaison chiffrée face aux concurrents français fin 2026, les améliorations déjà livrées dans le code, et la feuille de route pour la suite.

---

## 1. Audit sous 4 points de vue

### A. Point de vue Développeur (sécurité, architecture, dette)
| Constat initial | Statut / Correction appliquée |
|---|---|
| Redirection forcée vers `account.html` avant même de voir l'éditeur | **Corrigé** : essai immédiat sans compte + bandeau d'invitation + synchronisation automatique des brouillons locaux dès l'inscription. |
| Liste d'attente (`index.html`) uniquement en `localStorage` | **Corrigé** : persistée en SQLite via `POST /api/waitlist` (avec repli `localStorage` en hébergement statique). |
| Aucune route de suppression de devis ni de partage client | **Corrigé** : `DELETE /api/quotes/:number` + `POST /api/quotes/:number/share` + `GET/POST /api/public/quote`. |
| Risque de fuite mémoire (`attempts`), sessions expirées jamais purgées, pas d'en-têtes HTTP de sécurité | **Corrigé** : purge des sessions expirées, cache `attempts` borné, en-têtes `nosniff` / `SAMEORIGIN` / `Referrer-Policy`. |
| Risque de dérive de prix IA et absence de plafond de requêtes Gemini | **Corrigé** : les tarifs personnalisés de l'artisan écrasent toujours le prix retourné par l'IA ; quota quotidien (`ai_usage` : 60/j en essai, 300/j payant). |
| Tests limités (pas de tests de rendu facture/TVA/signature) | **Corrigé** : 14 tests automatisés (`npm test`) couvrant parseur, rendu conformité BTP, auth, CSRF, e-signature, admin et webhook Stripe. |
| **Reste à faire en prod** | Passer de SQLite à PostgreSQL si montée > quelques milliers d'utilisateurs simultanés ; ajouter réinitialisation de mot de passe par email (token expirant) et sauvegardes automatiques. |

### B. Point de vue Client final (celui qui reçoit et paie le devis)
| Exigence légale / expérience | Statut / Correction appliquée |
|---|---|
| Distinction Particulier vs Professionnel (B2B) | **Corrigé** : sélecteur `Particulier / Professionnel`, champ **SIREN client** (obligatoire pour la e-facture B2B), indemnité 40 € affichée uniquement en B2B. |
| Mentions BTP et TVA spécifiques | **Corrigé** : attestation simplifiée TVA 10 % / 5,5 % (logement > 2 ans), option **Autoliquidation BTP (art. 283-2 nonies CGI)**, franchise art. 293 B. |
| Identité complète de l'entreprise | **Corrigé** : champs Capital social, RCS/RM + ville du greffe, SIRET, TVA, décennale (assureur, contrat, couverture), IBAN pour le paiement de l'acompte. |
| Signature du devis sans imprimer ni scanner | **Corrigé** : page dédiée `sign.html?t=...` responsive mobile avec « bon pour accord », pad tactile/souris, horodatage et réinjection automatique dans le PDF. |
| Facture conforme après travaux | **Corrigé** : conversion 1 clic `Devis → Facture` (`F-AAAA-XXXX`), date d'exécution, échéance, mention escompte, déduction automatique de l'acompte déjà versé et **Net à payer**. |
| **Reste à faire** | Paiement de l'acompte par CB/virement directement après la signature (Stripe Payment Link), et envoi automatique par email avec PDF joint. |

### C. Point de vue Utilisateur (l'artisan sur le terrain)
| Besoin terrain | Statut / Correction appliquée |
|---|---|
| Tester sans créer de compte et conserver ses prix | **Corrigé** : utilisable en 5 secondes, prix modifiés mémorisés par prestation. |
| Transformer un devis en facture, dupliquer, suivre qui a payé | **Corrigé** : barre d'actions (`→ Facture`, `Dupliquer`, `Faire signer`, `CSV`, `Suppr.`), statuts (`Brouillon`, `Envoyé`, `Signé`, `Facturé`, `Payé`) et bande KPI (Signés / En attente / Encaissé). |
| PDF « à vos couleurs » | **Corrigé** : sélecteur de couleur d'accent appliqué sur les titres et totaux du PDF. |
| Export pour l'expert-comptable | **Corrigé** : bouton `CSV` exportant tous les documents (n°, type, client, SIREN, statut, HT, TVA, TTC). |
| **Reste à faire** | Logo uploadé sur le PDF, catalogue personnel éditable (ajouter/modifier ses propres ouvrages récurrents), vraie PWA hors-ligne pour les caves/zones blanches, recherche de client réutilisable (mini-CRM). |

### D. Point de vue Propriétaire de la plateforme (SaaS, marges, conformité)
| Enjeu business / légal | Statut / Correction appliquée |
|---|---|
| Conformité LCEN / RGPD / CGU-CGV | **Corrigé** : page `legal.html` créée et liée dans le footer et à l'inscription (avec clause de responsabilité sur les taux de TVA et devis). *À compléter avec votre SIRET/société avant ouverture commerciale.* |
| Cohérence entre promesses marketing et produit | **Corrigé** : les cartes tarifs de `index.html` reflètent exactement le produit réel, mènent vers `account.html` avec le plan et le toggle **Mensuel / Annuel (–20 %)** fonctionnel côté Stripe. |
| Visibilité sur les leads et revenus | **Corrigé** : route `GET /api/admin/stats` (protégée par `ADMIN_TOKEN`) retournant inscrits, essais actifs, abonnés par formule, MRR estimé, devis/signatures et leads de la liste d'attente. |
| **Reste à faire** | Emails transactionnels (bienvenue, relance fin d'essai J-3, réinitialisation mot de passe, envoi de devis), intégration d'une Plateforme Agréée (PA) pour Factur-X 2027, et hébergement Node persistant (ex. Railway / Render / VPS) à relier au domaine principal. |

---

## 2. Étude de marché (France, fin 2026)

Tarifs et positionnements relevés sur le marché français des logiciels devis/factures BTP (fin 2026) :

| Acteur | Prix mensuel public (HT) | Forces principales | Limites / angles d'attaque |
|---|---:|---|---|
| **Obat** | 25–32 € (micro) / 39–49 € (Pro) + **29 €/mois** option voix + **20 €/utilisateur** | Référence du marché, très complet (bibliothèques, suivi de chantier, PA Iopole) | Cher dès qu'on ajoute la voix (~78 € HT/mois) ou des salariés ; paramétrage plus lourd |
| **Tolteck** | 19 € (annuel) / 25 € (mensuel), utilisateurs illimités | Simple, rapide, mode hors-ligne reconnu | Pas de génération de devis par IA vocale ni de signature électronique native |
| **Batappli** | 39 à 119 € + **19 €/utilisateur** | Bibliothèque Batichiffrage très riche | Prise en main complexe, IA plafonnée (8–16 devis/mois sur les petites formules) |
| **Costructor** | Gratuit (sans IA) puis 12,50–50 € (annuel) | Plan gratuit attractif | IA en crédits limités (150/mois en Pro), signature payante à l'acte (0,90 €) en Pro |
| **Nouveaux entrants IA** (*Vulko*, *Khosmos*, *Maitrio*, *ChantierFlow*) | 14 à 25 € | Prix agressifs, IA intégrée, e-facture annoncée | Concurrence forte sur l'entrée de gamme « pas cher » |

### Ce que cette étude implique pour Devizo
1. **Ne pas se battre uniquement sur le prix bas** (14–19 € est déjà saturé). Il faut justifier **29 € (Solo) / 49 € (Pro) / 99 € (Équipe)** (ou 23 / 39 / 79 € en annuel) par la **vitesse terrain + l'encaissement** :
   - Contrairement à **Obat** qui facture la voix +29 €/mois en option, **Devizo inclut la dictée IA + la signature électronique illimitée dès l'offre cœur**, tout en restant bien moins cher (~49 € vs ~78 €).
   - Contrairement à **Tolteck**, Devizo offre la dictée IA et la signature mobile en 1 lien SMS/WhatsApp.
2. **Le déclencheur 2026-2027 est immédiat** : la réception des factures électroniques est obligatoire depuis septembre 2026 et l'émission TPE démarre en septembre 2027. La mention « Prêt pour la e-facture » doit devenir une vraie intégration (Factur-X + PA partenaire) avant le T2 2027.

---

## 3. Axes d'amélioration prioritaires pour la suite

### Priorité 1 — Conversion & Rétention immédiates (Semaines 1–4)
1. **Envoi réel d'emails transactionnels (Resend / Brevo)** :
   - Mot de passe oublié, confirmation d'inscription, relance automatique à J+10 de l'essai gratuit.
   - Envoi du devis/facture au client par email avec lien de signature + PDF.
2. **Logo sur le PDF + carnet de clients & catalogue éditable** :
   - Import d'un logo (PNG/JPG redimensionné côté client) et fiche client auto-complétée pour ne pas retaper un client régulier.
3. **Encaissement d'acompte Stripe Connect / Payment Link** :
   - Juste après la signature sur `sign.html`, proposer « Payer l'acompte de 30 % par carte ou virement » → raccourcit le délai d'encaissement de l'artisan (argument massue face à Tolteck).

### Priorité 2 — Différenciation Terrain & Conformité 2027 (Mois 2–4)
4. **Dictée vocale serveur (Whisper / Gemini Audio) + photo de chantier** :
   - La `Web Speech API` du navigateur est inégale sur iOS dans le bruit de chantier. Envoyer un mémo vocal enregistré (`MediaRecorder`) à Gemini Audio / Whisper + joindre 1-2 photos pour chiffrer un devis devient fiable à 100 % sur iPhone et Android.
5. **Mode hors-ligne (PWA + Service Worker + file de synchronisation)** :
   - Indispensable en sous-sol / zone blanche (le principal argument de Tolteck aujourd'hui).
6. **Facturation électronique réelle (Factur-X PDF/A-3 + XML & Plateforme Agréée)** :
   - Raccordement à une PA via API (ex. Iopole, Super PDP, Pennylane/Storecove selon partenariat) + archivage inaltérable anti-fraude TVA pour les factures émises.

### Priorité 3 — Scalabilité SaaS & Multi-utilisateurs (Mois 4–8)
7. **Vrai mode Équipe (plan 99 €)** : invitations de compagnons avec rôles (terrain = dictée sans voir la marge / gérant = validation et facturation) et situations de travaux (facturation à l'avancement + retenue de garantie 5 % pour les chantiers longs).
8. **Migration PostgreSQL + tableau de bord admin dédié** (à partir de `/api/admin/stats` déjà en place) pour suivre MRR, churn et cohortes d'essai.
