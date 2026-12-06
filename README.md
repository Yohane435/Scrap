# Scrap

Scrap permet de modifier des documents à partir d’images, de PDF et de fichiers DOCX. Ajoutez plusieurs fichiers ou numérisez plusieurs pages avec l’appareil photo, modifiez le texte extrait sur des feuilles A4, puis exportez le document complet.

## Lancer Scrap en local

```bash
npm install
npm run dev
```

## Fonctionnement de la reconnaissance de texte (OCR)

- Tesseract.js reconnaît le français et l’anglais dans le navigateur à partir des images et des PDF.
- Si aucun texte fiable n’est détecté sur une page, l’éditeur ne s’ouvre pas : Scrap invite à reprendre la photo ou à sélectionner une autre image.
- Les PDF avec texte sélectionnable sont lus directement ; PDF.js convertit les pages scannées en image avant l’OCR.
- Les images sont orientées selon leurs métadonnées, leurs marges vides sont réduites et leur contraste est amélioré avant l’OCR.
- Les fichiers DOCX sont lus dans le navigateur avec Mammoth : leur texte est importé directement, sans OCR.
- Les fichiers importés ne sont ni téléversés ni envoyés à un service de traitement.
- La pile d’import affiche un aperçu des images ; les fichiers peuvent être retirés, réordonnés ou les photos reprises avant la numérisation.
- Le document et ses modifications sont sauvegardés automatiquement dans le stockage local du navigateur.
- Lors de la première utilisation, Tesseract.js télécharge depuis jsDelivr son module de reconnaissance exécuté en arrière-plan, son moteur WebAssembly et les données linguistiques. Ce sont des ressources nécessaires à l’exécution, et non une API d’OCR. Une connexion Internet est requise pour les charger.
- La taille de chaque fichier sélectionné est limitée à 20 Mio.
- Les images, PDF et DOCX sont acceptés. La lecture des images dépend du navigateur et du format utilisé.

## Modification et export

Après le traitement, Scrap ouvre une page d’édition distincte. Chaque image importée et chaque page PDF devient une feuille A4 modifiable. Chaque DOCX fournit une feuille contenant le texte extrait, sans conserver sa mise en forme d’origine. L’éditeur permet de modifier les styles de paragraphe, de mettre le texte en gras, en italique, de le souligner ou de le barrer, de le surligner, de régler l’alignement et d’ajouter des listes et des tableaux. Il permet aussi de modifier les lignes et les colonnes des tableaux. Les fonctions d’annulation et de rétablissement, la navigation entre les feuilles et le décompte des mots et des caractères sont disponibles pendant l’édition.

Cliquez sur **Copier** pour copier le document et afficher une confirmation, ou choisissez **Télécharger**, puis le format TXT, PDF ou DOCX. Les formats PDF et DOCX conservent les mises en forme prises en charge et les sauts de page. La copie inclut la mise en forme enrichie si le navigateur le permet. Le format TXT contient du texte brut et ne conserve pas la mise en forme visuelle.

L’OCR extrait le texte et les sauts de ligne, mais ne reconstitue pas la mise en page complète du document d’origine. Vérifiez le résultat et ajoutez au besoin la mise en forme souhaitée dans l’éditeur avant l’export.

Pour vérifier les modifications, exécutez `npm run lint` et `npm run build`.
