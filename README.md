# Scrap

Scrap transforme des photos, des PDF et des documents Word en feuilles de texte modifiables. Le texte est extrait dans le navigateur, corrigé dans un éditeur visuel, puis copié ou téléchargé.

Ce guide présente l’application et ses choix techniques pour permettre à quelqu’un de la lancer, de la comprendre et de contribuer au code.

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Démarrer en local](#démarrer-en-local)
- [Utiliser l’application](#utiliser-lapplication)
- [Architecture](#architecture)
- [Données et confidentialité](#données-et-confidentialité)
- [Technologies](#technologies)
- [Contribuer et vérifier les changements](#contribuer-et-vérifier-les-changements)
- [Limites connues](#limites-connues)

## Fonctionnalités

- Import de plusieurs images, PDF ou DOCX en une fois, avec prévisualisation, réorganisation et suppression des fichiers avant traitement.
- Capture de plusieurs photos à l’aide de l’appareil photo du navigateur.
- Extraction du texte français et anglais à l’aide de Tesseract.js.
- Lecture du texte déjà présent dans les PDF ; OCR des pages PDF numérisées ou sans texte extractible.
- Extraction du texte brut des DOCX, sans OCR.
- Éditeur de texte riche organisé en feuilles A4, avec styles de titres, gras, italique, soulignement, barré, surlignage, alignement, listes, tableaux et historique annuler/rétablir.
- Navigation entre les feuilles, suppression d’une feuille, compteurs de mots et de caractères.
- Copie dans le presse-papiers et export en TXT, PDF ou DOCX.
- Sauvegarde automatique du document dans le stockage local du navigateur.
- Installation sur l’écran d’accueil et ouverture en mode application ; les pages déjà visitées et leurs ressources statiques sont mises en cache pour une consultation hors ligne.

## Démarrer en local

### Prérequis

- Node.js 20.9 ou une version plus récente.
- npm (fourni avec Node.js).
- Une connexion Internet lors de la première utilisation de l’OCR pour charger le moteur WebAssembly et les données de langue.

### Installation et lancement

À la racine du dépôt :

```bash
npm ci
npm run dev
```

Ouvrez ensuite [http://localhost:3000](http://localhost:3000). Aucune variable d’environnement ni service externe applicatif n’est requis.

Pour créer et lancer une version de production :

```bash
npm run build
npm run start
```

Le serveur `start` utilise le build créé par `npm run build`.

## Utiliser l’application

1. Sur la page d’accueil, sélectionnez des images, PDF ou DOCX, déposez-les dans la zone prévue ou prenez des photos avec l’appareil photo.
2. Vérifiez la pile de fichiers et réorganisez-la si nécessaire. L’ordre choisi détermine l’ordre des feuilles.
3. Lancez l’extraction. Scrap indique sa progression et les éventuelles erreurs.
4. Corrigez le texte dans l’éditeur. Chaque page d’image ou page de PDF devient une feuille ; chaque DOCX produit une feuille de texte.
5. Copiez le document ou téléchargez-le dans le format souhaité.

Les fichiers sélectionnés doivent faire au plus 20 Mio chacun. Le texte OCR peut contenir des erreurs : relisez-le avant de l’utiliser. Scrap extrait le texte, mais ne reconstitue pas la mise en page complète des documents d’origine.

Si une page ne contient aucun texte détecté, le lot reste dans la file et l’éditeur ne s’ouvre pas : reprenez la photo ou remplacez le fichier problématique, puis relancez l’extraction. Lorsqu’un fichier échoue pour une autre raison mais que des pages ont été extraites, ces pages peuvent être ouvertes dans l’éditeur et les fichiers en échec restent dans la file.

### Appareil photo

Le navigateur doit prendre en charge l’API caméra et l’accès doit être autorisé. En général, cette API nécessite un contexte sécurisé : `localhost` en développement ou HTTPS en déploiement. Si l’appareil photo ne s’ouvre pas, vérifiez les permissions du site et qu’aucune autre application ne l’utilise.

### Import et export

- **Images :** l’orientation intégrée est prise en compte quand le navigateur la fournit. L’image est réduite si son plus grand côté dépasse 2 800 pixels, les marges presque blanches sont rognées et une conversion en niveaux de gris avec contraste accru est appliquée avant l’OCR. Les formats réellement lisibles dépendent du navigateur.
- **PDF :** Scrap essaie d’abord de lire le texte sélectionnable. Les pages sans texte extractible sont rendues en image puis traitées par OCR. La qualité dépend de la résolution et de la qualité du document.
- **DOCX :** Mammoth extrait le texte brut. La mise en page et les styles d’origine ne sont pas importés.
- **TXT :** texte brut sans mise en forme. Lorsque le document contient plusieurs feuilles, le texte exporté inclut l’origine et le numéro de page de chaque feuille.
- **PDF et DOCX exportés :** les feuilles de Scrap deviennent des pages et les mises en forme prises en charge sont conservées. Les résultats peuvent différer de l’affichage dans l’éditeur.
- **Copie :** Scrap demande au navigateur de copier le texte et, si l’API le permet, sa mise en forme. Si la copie enrichie échoue, l’application essaie de copier le texte brut.

## Architecture

### Parcours des fichiers

```text
Page d’accueil (/)                    Éditeur (/editor)
sélection / caméra                    TipTap, une instance par feuille
        │                                      │
        ▼                                      ▼
Validation des formats et tailles       Mises à jour de OcrPage
        │                                      │
        ▼                                      ▼
Extraction DOCX / texte PDF / OCR       Sauvegarde locale automatique
        │                                      │
        └──────────── pages extraites ─────────┘
                                               │
                                               ▼
                                      Copie / TXT / PDF / DOCX
```

### Fichiers principaux

| Fichier | Responsabilité |
| --- | --- |
| `app/layout.tsx` | Layout racine, métadonnées, polices et fournisseur global du document. |
| `app/manifest.ts` | Manifeste d’installation de la PWA. |
| `app/pwa-registration.tsx` | Enregistrement progressif du service worker. |
| `public/sw.js` | Mise en cache des pages visitées, des ressources statiques et de l’app shell. |
| `public/icons/` | Icônes de l’application aux tailles requises par le manifeste. |
| `app/page.tsx` | Page d’accueil : sélection et validation des fichiers, appareil photo, prétraitement des images, extraction PDF/DOCX/OCR, progression et navigation vers l’éditeur. |
| `app/editor/page.tsx` | Route `/editor` : récupération de l’état, affichage des messages et chargement côté client de l’éditeur. |
| `app/document-editor.tsx` | Éditeurs TipTap par feuille, barre d’outils, navigation, compteurs, copie et export TXT/PDF/DOCX. |
| `app/document-store.tsx` | Type `OcrPage`, état partagé React, validation et persistance dans `localStorage`. |
| `app/pdf-document.tsx` | Conversion du contenu TipTap en composants PDF avec `@react-pdf/renderer`. |
| `app/brand.tsx` | Lien de marque commun vers l’accueil. |
| `app/globals.css` | Styles globaux, composants et mises en page responsive. |
| `next.config.ts` | Options Next.js et intégration du chargeur CSS Tailwind/Turbopack. |
| `eslint.config.mjs` | Configuration ESLint basée sur les règles Next.js et TypeScript. |

### Modèle du document

Un document est un tableau ordonné de `OcrPage` :

```ts
type OcrPage = {
  id: string;
  filename: string;
  pageNumber: number;
  text: string;
  content?: JSONContent;
};
```

`text` contient le texte extrait ou le texte courant. Après édition, `content` contient la représentation JSON de TipTap ; elle est utilisée pour restaurer les mises en forme. Si `content` est absent, l’éditeur construit son contenu initial à partir de `text`.

Les pages importées sont ajoutées au document existant. Leur identifiant est créé pendant l’extraction et sert notamment à retrouver la feuille lorsque l’ordre change ou qu’une page est supprimée. Les changements éditoriaux sont propagés au fournisseur via `updatePage`.

## Données et confidentialité

- Les fichiers importés sont lus localement par le navigateur ; Scrap ne les téléverse pas vers un serveur applicatif.
- L’OCR utilise Tesseract.js dans le navigateur. Au premier usage, le moteur, le WebAssembly et les données de langue sont téléchargés depuis jsDelivr. Ces ressources sont nécessaires au fonctionnement de l’OCR ; il ne s’agit pas d’un service d’OCR auquel les documents sont envoyés.
- Les fichiers sélectionnés restent dans l’état temporaire de la page d’accueil. Le document extrait et ses modifications sont enregistrés dans `localStorage` sous la clé `scrap.document.v1`.
- La sauvegarde est différée d’environ 500 ms après un changement, avec une tentative supplémentaire lorsque la page se ferme. Une erreur de quota ou de stockage est affichée dans l’application.
- La sauvegarde est propre à ce navigateur et à cet appareil. Effacer les données du site ou utiliser un autre navigateur supprime/ne retrouve pas ce document. Téléchargez une copie pour l’archiver.
- Le format sauvegardé possède actuellement la version `1`. Si le modèle persistant change, mettez à jour la validation et prévoyez la compatibilité ou la migration des données existantes.

## Technologies

| Technologie | Utilisation |
| --- | --- |
| Next.js 16, React 19, TypeScript | Application web et routage avec l’App Router. |
| Tiptap 3 | Édition de texte riche et représentation JSON du contenu. |
| Tesseract.js 7 | OCR français/anglais exécuté dans le navigateur. |
| PDF.js | Lecture du texte PDF et rendu des pages numérisées avant OCR. |
| Mammoth | Extraction de texte brut des fichiers DOCX importés. |
| `docx` | Création des fichiers DOCX exportés. |
| `@react-pdf/renderer` | Création des fichiers PDF exportés. |
| Tailwind CSS 4 | Base CSS chargée via Turbopack ; les styles de l’interface sont principalement dans `app/globals.css`. |
| ESLint | Vérification statique via la configuration Next.js. |

## Contribuer et vérifier les changements

### Scripts disponibles

| Commande | Résultat |
| --- | --- |
| `npm run dev` | Lance le serveur de développement. |
| `npm run lint` | Exécute ESLint sur le dépôt. |
| `npm run build` | Vérifie et construit l’application de production. |
| `npm run start` | Sert le build de production existant. |

Aucun script de tests automatisés n’est configuré pour le moment. Pour une modification de code, exécutez au minimum :

```bash
npm run lint
npm run build
```

Pour les changements qui touchent l’import ou l’édition, faites aussi un contrôle manuel dans le navigateur : import d’une image lisible, d’un PDF texte, d’un PDF numérisé et d’un DOCX ; correction et navigation entre feuilles ; rechargement pour vérifier la sauvegarde ; export des formats concernés. Pour l’appareil photo, vérifiez les permissions dans un navigateur et un contexte compatibles.

### Installation et utilisation hors ligne

En production, servez Scrap en HTTPS, puis utilisez le bouton « Télécharger Scrap » ou la commande d’installation du navigateur (ou « Ajouter à l’écran d’accueil » sur iOS). Le manifeste et le service worker permettent l’installation et la réouverture des pages mises en cache. Au premier lancement d’une numérisation, le navigateur demande l’autorisation de notification si elle n’a pas encore été définie. Une notification est envoyée si le traitement se termine en arrière-plan; appuyer dessus ouvre l’éditeur. Comme l’OCR est exécuté sur l’appareil, ces notifications locales ne nécessitent ni serveur push ni clés VAPID.

L’extraction OCR a besoin d’Internet lors du premier chargement du moteur et des données de langue Tesseract.js. Hors ligne, la modification et l’export des documents déjà ouverts restent disponibles, mais les ressources nécessaires à un premier OCR doivent avoir été téléchargées auparavant.

Les variables `NEXT_PUBLIC_VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` sont réservées à une future intégration Web Push et sont listées dans `.env.example`. Elles ne sont pas lues par l’application actuelle : les renseigner dans Vercel n’active pas de notifications push serveur. Les notifications de fin de numérisation sont locales au navigateur.

### Repères pour modifier le code

- L’application est actuellement entièrement côté client : l’import, l’OCR, l’édition, la persistance et les exports ne reposent pas sur une API métier.
- Gardez la validation des formats et de la taille à l’entrée. La limite actuelle est définie par `MAX_FILE_SIZE` dans `app/page.tsx`.
- Lorsqu’un nouveau type de contenu est ajouté à TipTap, vérifiez également ses conversions dans les exports DOCX et PDF : les formats exportés ne prennent pas automatiquement en charge toutes les extensions.
- Lorsqu’un changement touche le document sauvegardé, tenez compte de `STORAGE_KEY`, de la version et du validateur dans `app/document-store.tsx`.
- N’ajoutez pas de secret ni de fichier `.env` au dépôt. Aucun n’est nécessaire au fonctionnement actuel.
- Les messages et l’interface existants sont en français ; conservez cette langue et les conventions de composants déjà en place.

## Limites connues

- L’OCR ne reconstitue pas les colonnes, tableaux, images, polices ou la mise en page d’origine.
- Les DOCX importés sont réduits à leur texte brut ; ils ne sont pas importés comme documents Word mis en forme.
- La précision OCR dépend de l’image, du contraste, de la résolution et de la langue. Les textes manuscrits ou les mises en page complexes peuvent être mal reconnus.
- Une connexion Internet est nécessaire au chargement initial des ressources Tesseract.js.
- Le stockage local du navigateur a une capacité limitée et peut être désactivé ou effacé par l’utilisateur.
- Il n’y a ni compte utilisateur, ni synchronisation entre appareils, ni backend applicatif.
