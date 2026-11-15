# Module d'apprentissage (ml/) — brancher une IA mesurée sur COOPAGRI-AZA

Ce dossier est **séparé de l'application**. Il permet de :

1. préparer un jeu de photos de feuilles de cacaoyer,
2. entraîner un réseau de neurones (apprentissage par transfert) sur **ta carte GTX 1080**,
3. **mesurer honnêtement** ce qu'il vaut sur des photos qu'il n'a jamais vues,
4. le mettre à disposition de l'application sous forme d'un petit service local.

L'application COOPAGRI-AZA ne change pas : elle appelle déjà un « fournisseur d'IA » par HTTP. Ce service en est un.

> **Ce qui a été vérifié, et ce qui ne l'a pas été.**
> Vérifié (sur Linux, processeur, avec de FAUSSES images colorées) : toute la chaîne fonctionne — préparation, entraînement, évaluation, service, application en mode `AI_MODE=real` (swollen shoot → « suspicion », sain → « aucun signe repéré », anthracnose → « indéterminé », mauvaise clé → diagnostic en erreur).
> **Non vérifié** : le fonctionnement sur ta GTX 1080 / Windows, la lecture du vrai jeu de données (le format « photos + .xml » a été reconnu d'après ta sortie de `inspect_dataset.py`, mais je n'ai jamais vu le contenu d'un `.xml`, donc les noms d'objets sont encore supposés — c'est le rôle de l'étape 3 de le confirmer), et bien sûr **la qualité du modèle sur de vraies photos**. Aucun chiffre de performance n'existe tant que tu n'as pas lancé l'évaluation toi-même.

---

## Étape 0 — Ce qu'il te faut

- Windows avec ta GTX 1080 et un **pilote NVIDIA récent** (installe la dernière version depuis nvidia.com).
- **Python 3.11 ou 3.12** (python.org, cocher « Add Python to PATH »).
- ~15 Go de disque libre (PyTorch ≈ 3 Go, jeu de données et modèles).
- Les commandes se tapent dans **PowerShell**, dans le dossier `ml\`.

## Étape 1 — Environnement Python

```powershell
cd coopagri-aza\ml
python -m venv venv
venv\Scripts\Activate.ps1
```

> Si PowerShell refuse d'exécuter le script : `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, puis recommence.

## Étape 2 — Installer PyTorch **adapté à la GTX 1080**

La GTX 1080 est de génération « Pascal ». Les versions récentes de PyTorch compilées pour CUDA 12.8 et plus ne la gèrent plus. Il faut donc une version **cu126**, et il faut l'installer **avant** le reste :

```powershell
pip install torch==2.14.0 torchvision==0.29.0 --index-url https://download.pytorch.org/whl/cu126
pip install -r requirements.txt
python check_gpu.py
```

`check_gpu.py` doit finir par **« OK, la carte calcule correctement »**. Si ce n'est pas le cas, **ne lance pas l'entraînement** (il durerait des heures sur processeur) et envoie-moi le texte affiché.

> Ces numéros de version viennent de mes vérifications du moment ; je n'ai pas pu tester le téléchargement depuis mon environnement. Si `pip` dit qu'une version n'existe pas, copie-moi le message : on ajuste.

## Étape 3 — Récupérer le jeu de données et l'inspecter

Jeu visé : **« KaraAgro AI Cocoa »** (photos de cacaoyers au Ghana, annotées par boîtes ; classes : swollen shoot / CSSVD, anthracnose, feuille saine). Cherche ce nom sur **Harvard Dataverse**.

1. **Lis la licence et les conditions d'utilisation avant de télécharger**, et note-les : tu devras les citer dans le mémoire.
2. Télécharge-le dans `ml\raw\`. Il arrive en trois archives (`anthracnose_01.zip`, `cssvd_01.zip`, `healthy_01.zip`). **Décompresse chacune dans son propre dossier** (`raw\anthracnose_01\`, `raw\cssvd_01\`, `raw\healthy_01\`) et **ne fusionne jamais ces dossiers** : le nom du dossier fait partie de l'information, et des fichiers de même nom s'écraseraient.
3. Lance l'inspection (elle ne modifie rien) :

```powershell
python inspect_dataset.py raw
```

Elle affiche, par dossier, le nombre de photos et les types d'objets annotés dans les `.xml`, les **doublons exacts** (y compris entre classes différentes) et les **groupes de noms** de fichiers. **Envoie-moi tout le texte affiché** avant de continuer.

## Étape 4 — Préparer les données

```powershell
python prepare_dataset.py --src raw --dst data
```

Crée `data\train`, `data\val`, `data\test` (80 / 10 / 10 %, tirage reproductible), `manifest.csv` et `dataset_report.json`.

Règles à connaître (elles seront à expliquer au jury) :
- Les annotations sont des **boîtes** sur des photos, pas des étiquettes de photo. On en tire **une étiquette par photo** : d'abord les objets du `.xml` (priorité swollen shoot > anthracnose > sain), sinon le nom du dossier. Une photo dont le dossier et le `.xml` se contredisent est **exclue** et comptée.
- Les **photos strictement identiques** ne sont gardées qu'une fois ; si elles portent deux étiquettes différentes, elles sont toutes exclues.
- Le découpage se fait **par groupe de noms de fichiers** (les fichiers qui ne diffèrent que par `-12_3_4` ou `(1)` restent ensemble). C'est une **hypothèse non vérifiée** (ils viennent peut-être de la même photo d'origine). Elle réduit le risque de fuite entre entraînement et test, sans l'éliminer : deux photos du même plant prises à des moments différents ne sont pas détectées.
- Les photos mêlant plusieurs classes sont signalées dans le rapport ; `--exclude-mixed` les retire.

## Étape 5 — Entraîner

```powershell
python train.py --data data --out models\run1 --arch resnet50 --epochs 30
```

- Alternatives plus légères si la mémoire de la carte manque : `--arch resnet18` ou `--batch-size 16`.
- La GTX 1080 n'a pas de « tensor cores » : le script n'utilise donc pas la précision mixte (c'est voulu).
- L'entraînement s'arrête tout seul quand le modèle cesse de progresser en validation (patience 5 époques).
- Résultats : `models\run1\best.pt` (meilleur modèle) et `history.json` (courbes).

## Étape 6 — Évaluer, **une seule fois**

```powershell
python evaluate.py --data data --model models\run1\best.pt
```

Produit `models\run1\evaluation_test\rapport.md` (+ `metrics.json`, `confusion_matrix.csv`, `predictions.csv`).

**Règle d'or : on lance cette évaluation une fois, quand le modèle est figé.** Si tu changes le modèle en regardant le test, le test ne mesure plus rien. Pour comparer plusieurs réglages, utilise `--split val`.

### Étape 6 bis — Mesurer la fuite entre entraînement et test (à faire avant de citer un chiffre)

```powershell
python check_leakage.py --data data --predictions models\run1\evaluation_test\predictions.csv
```

Le script cherche, pour chaque photo de test, la photo d'entraînement qui lui ressemble le plus (empreinte perceptuelle). Il écrit dans `data\fuite\` : `fuite.json`, `paires_test_train.csv` et surtout **`paires_les_plus_proches.jpg`** : ouvre-la et regarde si les paires sont réellement la même feuille. Le seuil « proche » est un choix (20 bits sur 256) ; une empreinte ne prouve pas à elle seule que deux photos sont identiques, c'est ton œil qui tranche.
Avec `--predictions`, il donne l'exactitude sur les photos de test **sans** jumelle proche : c'est le chiffre le plus honnête à citer à côté de l'exactitude complète. Si beaucoup de photos ont une jumelle, dis-le-moi : il faudra refaire le découpage par groupes de photos proches et réentraîner.

Comment lire le rapport :
- **Exactitude** avec son **intervalle de confiance à 95 %** : plus l'intervalle est large, moins le chiffre est fiable.
- **Rappel du swollen shoot** : parmi les vraies photos malades, combien l'application signale en « suspicion ». C'est le chiffre le plus important.
- **« Cas manqués les plus graves »** : photos malades que l'application déclarerait « aucun signe repéré ».
- **Fausses alertes** : photos sans swollen shoot signalées « suspicion ».
- Le tableau « Ce que l'application afficherait » applique **la même règle que le serveur** (seuil de prudence 0,6 ; anthracnose → « indéterminé »).

## Étape 7 — Brancher le modèle sur l'application

Dans **deux fenêtres PowerShell** (venv activé dans la première) :

```powershell
# Fenêtre 1 — le service d'analyse
$env:SERVICE_API_KEY = "mets-ici-une-longue-chaine-aleatoire"
python serve.py --model models\run1\best.pt --port 8001
```

Dans `backend\.env` (le même secret, **jamais dans un chat, un mail ou le dépôt**) :

```
AI_MODE=real
AI_PROVIDER=modele-local
AI_API_URL=http://127.0.0.1:8001/predict
AI_API_KEY=mets-ici-la-même-chaine
AI_MODEL_VERSION=resnet50-run1
AI_LABELS_SWOLLEN=cssvd
AI_LABELS_HEALTHY=healthy
```

Redémarre le backend (`npm start` dans `backend\`). La classe `anthracnose` n'est volontairement dans aucune des deux listes : l'application l'affiche « indéterminé » (la version 1 ne couvre que le swollen shoot). Le service n'écoute que sur ta machine (127.0.0.1) et refuse de démarrer sans clé.

> Le badge « Simulation » disparaît alors, et l'application affiche la version du modèle sur chaque diagnostic.

## Ce que tu peux dire au jury (et ne pas dire)

**Tu peux dire**, une fois l'évaluation faite : « Le module d'IA est interchangeable. Pour la version 1, j'ai entraîné un réseau (ResNet50, pré-entraîné sur ImageNet) sur le jeu public KaraAgro, et je l'ai évalué sur [N] photos mises de côté : rappel du swollen shoot de [X] % (IC 95 % : [a]–[b]), [Y] % de fausses alertes. » en recopiant les chiffres du rapport.

**Ne dis pas** :
- que l'outil « diagnostique » ou « détecte la maladie » : il signale une **suspicion à confirmer** par un agent ;
- que ces chiffres valent pour les cacaoyers de Côte d'Ivoire ou du terrain : le jeu vient d'ailleurs (Ghana, 2021) et le test vient du même jeu ;
- que le score est une probabilité de maladie : il n'est **pas calibré** ;
- que le modèle est « validé » ou « prêt pour la production ».

**Limites à écrire dans le mémoire** : même source de données pour l'entraînement et le test, fuite possible entre photos d'un même plant, changement de contexte (région, téléphone, saison), étiquettes déduites de boîtes, jeu non conçu pour un usage de terrain, aucune validation par un agronome.

## Tester la chaîne sans le vrai jeu de données (facultatif)

```powershell
python make_synthetic_dataset.py --dst fake_dataset
python prepare_dataset.py --src fake_dataset --dst data_fake
python train.py --data data_fake --out models\fake --arch resnet18 --epochs 2 --no-pretrained
```

**À ne JAMAIS utiliser dans le mémoire** : ce sont des taches de couleur, pas des feuilles. Une exactitude de 100 % dessus ne prouve rien d'autre que « les scripts tournent ».

## Dépannage rapide

| Symptôme | Piste |
|---|---|
| `check_gpu.py` : « AUCUNE carte utilisable » | pilote NVIDIA à jour ? PyTorch installé avec `--index-url …/cu126` ? |
| « CUDA out of memory » | `--batch-size 16` ou `--arch resnet18` |
| `prepare_dataset.py` : « dossier non vide » | supprime `data\` (le script refuse d'écraser un jeu existant) |
| Application : « IA non configurée » (503) | `AI_API_URL` ou `AI_API_KEY` vides dans `backend\.env` |
| Diagnostic en `error` | service `serve.py` arrêté, port différent, ou clés différentes des deux côtés |
