# HélioPilot — simulateur d'ensoleillement terrain

Application web 100 % côté client : trajectoire du soleil sur vue satellite ou cadastre,
comparaison été / hiver, boussole terrain et fiche client imprimable. Aucun backend, aucune base de données.

## Arborescence

```
├── index.html          page unique
├── .htaccess           compression, cache, en-têtes (Apache / o2switch)
├── assets/logo.svg     logo HélioPilot (favicon)
├── css/style.css       charte graphique, responsive, impression
└── js/
    ├── utils.js        angles, formats FR, dates
    ├── solar.js        calculs SunCalc (position, trajectoire, heures pleines)
    ├── diagram.js      trajectoire solaire en SVG (carte + fiche)
    ├── map.js          Leaflet : satellite, cadastre, marqueur, carte de la fiche
    ├── search.js       API Adresse (autocomplétion, géocodage inverse)
    ├── state.js        URL partageable, favoris, préférences
    ├── compass.js      boussole (DeviceOrientationEvent)
    ├── export.js       fiche imprimable (repli)
    ├── pdf.js          export PDF direct (jsPDF + carte recomposée)
    └── app.js          orchestration
```

## Déploiement (o2switch)

1. Transférez tout le dossier par FTP (ou le gestionnaire de fichiers cPanel) dans `public_html/` ou un sous-dossier.
2. Activez le certificat SSL (AutoSSL) puis décommentez le bloc « HTTPS obligatoire » du `.htaccess`.
   **Le GPS et la boussole ne fonctionnent qu'en HTTPS** sur mobile.

## Test en local

Ouvrir `index.html` directement fonctionne (les scripts ne sont pas des modules ES),
mais un petit serveur local est préférable :

```
python -m http.server 8080
```

## Paramètres d'URL

`?lat=43.6047&lng=2.2447&date=2025-06-21&time=14:30` — plus, en option :
`z` (zoom), `fond` (`satellite` | `cadastre`), `vue` (trajectoires affichées : `e` été, `h` hiver, `j` jour choisi, `p` soleil à présent, ex. `vue=ehjp`).
`adr` (adresse affichée, réutilisée telle quelle à l'ouverture du lien).

Les liens partagés (PDF, « Copier le lien ») pointent vers l'adresse publique
`PUBLIC_URL` définie dans `js/state.js` lorsque l'appli est ouverte en local
(`file://`, `localhost`). **Après la mise en ligne sur o2switch, remplacez-la par
la nouvelle adresse** (ex. `https://soleil.ton-agence.fr/`).

## Lecture de la carte

- Pastilles numérotées = position du soleil à chaque heure pleine (heure locale), projetée au sol :
  plus le soleil est haut, plus la pastille est proche du point d'étude ; lever et coucher sont sur le cercle pointillé.
- Rouge = 21 juin (été), bordeaux = 21 décembre (hiver), blanc = jour choisi, soleil jaune = heure du curseur.
- Les boutons de légende en haut à gauche affichent / masquent chaque trajectoire.

## Notes

- Heures affichées dans le fuseau horaire de l'appareil (France : heure légale).
- Recherche : `api-adresse.data.gouv.fr`, avec bascule automatique vers
  `data.geopf.fr/geocodage` (nouvelle adresse officielle de l'API BAN) si l'ancienne ne répond plus.
- Export : « Exporter en PDF » télécharge directement un fichier PDF (carte + trajectoires été / hiver + tableau).
  jsPDF est chargé à la demande. En cas d’échec, repli automatique sur la fiche imprimable
  (« Enregistrer au format PDF »).
- Police : pile système (`Inter` si installée). Pour imposer Inter, auto-hébergez les fichiers
  `.woff2` dans `assets/fonts/` avec un `@font-face` (évite d'appeler Google Fonts, préférable pour le RGPD).
- Simulation astronomique théorique hors relief, végétation et masques bâtis.
