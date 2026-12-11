// Bibliothèque de prestations courantes (prix HT indicatifs, à ajuster par l'artisan).
// kw = mots-clés (sans accents, minuscules) utilisés pour reconnaître la prestation dans une dictée.
(typeof window !== "undefined" ? window : globalThis).DEVIZO_CATALOG = [
  // Plomberie / chauffage
  { id: "ce200", trade: "Plomberie", label: "Fourniture et pose chauffe-eau électrique 200 L", unit: "u", price: 1140, kw: ["chauffe-eau", "chauffe eau", "ballon", "cumulus"] },
  { id: "depce", trade: "Plomberie", label: "Dépose et évacuation ancien chauffe-eau", unit: "u", price: 90, kw: ["depose de l'ancien", "depose ancien", "evacuation ancien", "enlever l'ancien"] },
  { id: "gsec", trade: "Plomberie", label: "Groupe de sécurité + raccords", unit: "u", price: 85, kw: ["groupe de securite"] },
  { id: "wc", trade: "Plomberie", label: "Remplacement WC complet (fourniture et pose)", unit: "u", price: 420, kw: ["wc", "toilette", "cuvette"] },
  { id: "wcsusp", trade: "Plomberie", label: "Fourniture et pose WC suspendu avec bâti", unit: "u", price: 890, kw: ["wc suspendu", "bati support"] },
  { id: "lavabo", trade: "Plomberie", label: "Fourniture et pose lavabo / vasque avec mitigeur", unit: "u", price: 380, kw: ["lavabo", "vasque"] },
  { id: "mitig", trade: "Plomberie", label: "Remplacement mitigeur", unit: "u", price: 145, kw: ["mitigeur", "robinet"] },
  { id: "douche", trade: "Plomberie", label: "Fourniture et pose receveur de douche + paroi", unit: "u", price: 1250, kw: ["douche", "receveur", "italienne"] },
  { id: "baign", trade: "Plomberie", label: "Dépose baignoire", unit: "u", price: 220, kw: ["baignoire"] },
  { id: "fuite", trade: "Plomberie", label: "Recherche et réparation de fuite", unit: "forfait", price: 180, kw: ["fuite"] },
  { id: "debouch", trade: "Plomberie", label: "Débouchage canalisation", unit: "forfait", price: 150, kw: ["deboucher", "debouchage", "bouche"] },
  { id: "radiat", trade: "Chauffage", label: "Fourniture et pose radiateur", unit: "u", price: 520, kw: ["radiateur"] },
  { id: "chaud", trade: "Chauffage", label: "Entretien annuel chaudière gaz", unit: "u", price: 120, kw: ["entretien chaudiere", "entretien de la chaudiere"] },
  { id: "pac", trade: "Chauffage", label: "Pompe à chaleur air/eau (fourniture et pose)", unit: "u", price: 11500, kw: ["pompe a chaleur", "pac"] },

  // Électricité
  { id: "prise", trade: "Électricité", label: "Création prise de courant 16 A", unit: "u", price: 95, kw: ["prise"] },
  { id: "inter", trade: "Électricité", label: "Création point lumineux + interrupteur", unit: "u", price: 125, kw: ["point lumineux", "interrupteur", "luminaire", "spot"] },
  { id: "tableau", trade: "Électricité", label: "Remplacement tableau électrique (mise aux normes)", unit: "u", price: 1450, kw: ["tableau electrique", "tableau", "mise aux normes", "disjoncteur"] },
  { id: "vmc", trade: "Électricité", label: "Fourniture et pose VMC simple flux", unit: "u", price: 680, kw: ["vmc", "ventilation"] },
  { id: "rj45", trade: "Électricité", label: "Création prise RJ45", unit: "u", price: 110, kw: ["rj45", "prise rj45", "prise reseau", "ethernet"] },
  { id: "irve", trade: "Électricité", label: "Borne de recharge véhicule électrique 7 kW", unit: "u", price: 1490, kw: ["borne", "recharge"] },

  // Peinture / revêtements
  { id: "peintmur", trade: "Peinture", label: "Peinture murs (2 couches, préparation incluse)", unit: "m²", price: 28, kw: ["peinture mur", "peindre les murs", "peinture des murs", "peinture", "peindre"] },
  { id: "peintplaf", trade: "Peinture", label: "Peinture plafond (2 couches)", unit: "m²", price: 32, kw: ["plafond", "peinture plafond", "peinture du plafond", "peindre le plafond"] },
  { id: "enduit", trade: "Peinture", label: "Enduit de rebouchage et lissage", unit: "m²", price: 18, kw: ["enduit", "lissage", "reboucher"] },
  { id: "papier", trade: "Peinture", label: "Dépose papier peint", unit: "m²", price: 9, kw: ["papier peint"] },
  { id: "faience", trade: "Carrelage", label: "Fourniture et pose faïence murale", unit: "m²", price: 85, kw: ["faience"] },
  { id: "carrel", trade: "Carrelage", label: "Fourniture et pose carrelage sol", unit: "m²", price: 75, kw: ["carrelage", "carreler"] },
  { id: "depcarr", trade: "Carrelage", label: "Dépose carrelage existant + évacuation", unit: "m²", price: 25, kw: ["depose carrelage", "depose du carrelage", "enlever le carrelage"] },
  { id: "ragr", trade: "Carrelage", label: "Ragréage sol", unit: "m²", price: 22, kw: ["ragreage"] },
  { id: "parquet", trade: "Revêtements", label: "Fourniture et pose parquet flottant", unit: "m²", price: 55, kw: ["parquet", "stratifie"] },

  // Menuiserie / maçonnerie / plâtrerie
  { id: "porte", trade: "Menuiserie", label: "Fourniture et pose porte intérieure", unit: "u", price: 390, kw: ["porte interieure", "porte"] },
  { id: "fenetre", trade: "Menuiserie", label: "Fenêtre PVC double vitrage (fourniture et pose)", unit: "u", price: 780, kw: ["fenetre", "double vitrage"] },
  { id: "volet", trade: "Menuiserie", label: "Volet roulant électrique", unit: "u", price: 640, kw: ["volet"] },
  { id: "cuisine", trade: "Menuiserie", label: "Pose de cuisine (hors fourniture)", unit: "ml", price: 210, kw: ["cuisine"] },
  { id: "placo", trade: "Plâtrerie", label: "Cloison placo BA13 sur ossature", unit: "m²", price: 48, kw: ["cloison", "placo", "plaque de platre"] },
  { id: "isol", trade: "Isolation", label: "Isolation combles perdus (laine soufflée)", unit: "m²", price: 30, kw: ["isolation", "combles", "isoler"] },
  { id: "dalle", trade: "Maçonnerie", label: "Dalle béton (coulage et finition)", unit: "m²", price: 95, kw: ["dalle", "beton"] },
  { id: "ouvert", trade: "Maçonnerie", label: "Ouverture mur porteur avec IPN", unit: "forfait", price: 3200, kw: ["mur porteur", "ipn", "ouverture"] },

  // Divers
  { id: "mo", trade: "Divers", label: "Main d'œuvre", unit: "h", price: 48, kw: ["main d'oeuvre", "heure", "heures"] },
  { id: "depl", trade: "Divers", label: "Déplacement", unit: "forfait", price: 45, kw: ["deplacement"] },
  { id: "gravats", trade: "Divers", label: "Évacuation gravats en déchetterie", unit: "forfait", price: 150, kw: ["gravats", "dechetterie", "benne"] },
  { id: "protect", trade: "Divers", label: "Protection et nettoyage du chantier", unit: "forfait", price: 80, kw: ["protection", "nettoyage", "bacher"] },
];
