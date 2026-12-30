# Hermes sur Google Play et l'App Store

Ce dossier contient la coque de l'app. Elle ouvre Hermes en ligne (https://app.myautomation.com.de)
et ajoute ce que seul un vrai téléphone sait faire :

- scanner les codes-barres avec la caméra (caisse, réception, fiche article) ;
- recevoir les alertes (stock bas, compte rendu du soir, fin d'essai), même quand Hermes est fermé ;
- vendre sans réseau (la vente part toute seule au retour du réseau) ;
- ouvrir Hermes avec l'empreinte ou le visage ;
- supprimer son compte depuis l'app (exigé par Apple et Google).

Presque toutes les mises à jour de Hermes arrivent dans l'app sans repasser par les stores.
Il faut une nouvelle version dans les stores seulement si on change ce dossier.

## Identité de l'app

- Nom : Hermes
- Identifiant : `de.com.myautomation.hermes` (le même chez Google et Apple, ne plus le changer)
- Icône et écran de lancement : la mascotte sur fond menthe (`assets/`, régénérés avec `npm run icones`)

## À faire une seule fois (par Mike)

### 1. Firebase (gratuit) : pour les alertes
1. Sur https://console.firebase.google.com, créer un projet « Hermes ».
2. Ajouter une app Android avec l'identifiant `de.com.myautomation.hermes` : télécharger `google-services.json`.
3. Ajouter une app Apple avec le même identifiant : télécharger `GoogleService-Info.plist`.
4. Paramètres du projet > Comptes de service > « Générer une nouvelle clé privée » : un fichier JSON se télécharge.
   Copier tout son contenu dans Vercel (projet nextjs-boilerplate, Production) sous le nom `FIREBASE_SERVICE_ACCOUNT`.
   Ne jamais coller cette clé dans une conversation.
5. Pour l'iPhone : dans Firebase > Cloud Messaging, ajouter la clé APNs créée chez Apple (Certificates, Identifiers & Profiles > Keys).

### 2. Comptes des stores
- Google Play Console : 25 $ une seule fois. Un compte personnel doit faire tester l'app par 12 personnes pendant 14 jours avant de pouvoir la publier.
- Apple Developer Program : 99 $ par an, payé avec une carte au nom de Mike. Le nom légal s'affiche comme vendeur.

### 3. Codemagic (fabrique l'app sans Mac, 250 minutes gratuites par mois)
1. Se connecter sur https://codemagic.io avec GitHub et ajouter le dépôt `Mike1272-Bus/nextjs-boilerplate`.
2. Android : Team settings > Code signing identities > créer une clé Android nommée `hermes_cle_android`.
3. Groupe de variables `firebase` : `GOOGLE_SERVICES_JSON` et `GOOGLE_SERVICE_INFO_PLIST` (contenu des fichiers encodé en base64).
4. Groupe `google_play` : `GCLOUD_SERVICE_ACCOUNT_CREDENTIALS` (compte de service Google Play).
5. iPhone : ajouter la clé App Store Connect sous le nom `Hermes App Store`, et la variable `APP_STORE_APPLE_ID` (numéro de l'app dans App Store Connect).
6. Lancer les workflows `hermes-android` puis `hermes-ios` (fichier `codemagic.yaml` à la racine).
   Android part en test interne, iPhone part sur TestFlight. La publication publique se fait à la main, après test.

## Règles des stores déjà prises en compte

- Apple 4.2 (pas un simple site) : scan, alertes, vente sans réseau, empreinte.
- Apple 5.1.1(v) : « Supprimer mon compte » dans Mon profil.
- Apple 3.1.1 : sur iPhone, l'app n'affiche aucun prix ni bouton de paiement de l'abonnement.
  L'abonnement se règle en dehors de l'app (Hermes est vendu aux entreprises).
- Sans réseau au tout premier lancement, l'app montre une page « Pas de réseau » (`www/erreur.html`).
