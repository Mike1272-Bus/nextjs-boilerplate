# Fiches des stores : Hermes

Textes prêts à coller dans Google Play Console et App Store Connect. À relire par Mike avant d'envoyer.

## Commun

- Nom de l'app : Hermes
- Sous-titre (App Store, 30 caractères max) : Stock et ventes de la boutique
- Description courte (Google Play, 80 caractères max) : Vos ventes, votre stock et vos alertes, même quand le réseau coupe.
- Catégorie : Économie et entreprise (Apple : Business ; Google : Entreprise)
- Langue principale : français
- Développeur : My automation, Lubumbashi
- Site : https://myautomation.com.de
- Contact : mike@myautomation.com.de
- Mots-clés (App Store, 100 caractères max) : stock,vente,caisse,boutique,inventaire,code-barres,commerce,magasin,RDC,FC

## Description longue

Hermes vous dit chaque soir combien votre boutique a vendu, et ce qu'il faut racheter avant la rupture.

Au comptoir, le vendeur scanne le code-barres avec la caméra du téléphone : l'article s'ajoute au panier, le total se calcule tout seul.

Quand le réseau coupe, la vente continue. Elle est gardée dans le téléphone et envoyée dès que le réseau revient.

Vous recevez une alerte sur votre téléphone quand un article arrive au bas de son stock, et le compte rendu de la journée chaque soir.

Plusieurs boutiques, plusieurs vendeurs : chacun se connecte avec son nom et son code PIN, et vous voyez tout depuis votre téléphone ou votre ordinateur.

Hermes s'ouvre avec votre empreinte ou votre visage, sans retaper le code.

Prix en francs congolais ou en dollars. 7 jours d'essai, avec toute votre équipe.

## Notes pour la vérification d'Apple (App Review)

Hermes est un outil de gestion vendu aux entreprises (boutiques, dépôts, pharmacies) pour leurs vendeurs.
L'abonnement est conclu entre My automation et l'entreprise, en dehors de l'app : l'app n'affiche aucun prix
et ne propose aucun achat (règle 3.1.3(c), services aux entreprises).

Fonctions propres au téléphone à tester :
1. Nouvelle vente > bouton « Scanner » : scan d'un code-barres avec la caméra.
2. Mon profil > « Recevoir les alertes » : notifications de stock bas et du compte rendu du soir.
3. Mettre le téléphone en mode avion > Nouvelle vente : la vente est gardée et envoyée au retour du réseau.
4. Mon profil > « Ouvrir avec l'empreinte » : Face ID à l'ouverture.
5. Mon profil > « Supprimer mon compte ».

Compte de démonstration (à créer par Mike avant l'envoi, avec des articles qui ont un code-barres) :
- Code entreprise : à remplir
- Nom : à remplir
- Code PIN : à remplir

## Confidentialité (à déclarer dans les deux stores)

- Données collectées : nom, numéro WhatsApp, nom de la boutique, ventes et stock. Utilisées seulement pour faire marcher Hermes.
- Caméra : seulement pour lire les codes-barres, aucune image gardée.
- Aucune publicité, aucune revente de données, aucun suivi entre apps.
- Suppression : depuis l'app (Mon profil > Supprimer mon compte) ou sur demande à mike@myautomation.com.de.
- Une page « Politique de confidentialité » en ligne est obligatoire dans les deux stores : à publier sur le site avant l'envoi.

## Images à fournir

- Icône : `assets/icon-only.png` (1024 x 1024).
- Captures d'écran : téléphone (6,7 pouces et 6,5 pouces pour Apple, au moins 2 pour Google), à faire sur le compte de démonstration.
- Google Play : bannière 1024 x 500 (mascotte + « Hermes »).
