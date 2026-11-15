"""NE PAS UTILISER POUR LE MÉMOIRE. Fabrique de FAUSSES images, uniquement pour vérifier que la chaîne
(préparation -> entraînement -> évaluation -> service -> application) fonctionne de bout en bout.

Les images sont des motifs colorés bruités, au format Supervisely, avec trois classes qu'un réseau
distingue trivialement par la couleur. Une bonne exactitude sur ces images ne prouve RIEN sur les
cacaoyers : elle prouve seulement que les scripts ne sont pas cassés.

    python make_synthetic_dataset.py --dst fake_dataset --per-class 40
"""
import argparse
import json
import random
from pathlib import Path

import numpy as np
from PIL import Image

TINT = {"cocoa-swollen-shoot-virus-leaf": (200, 70, 60), "anthracnose-leaf": (70, 90, 200), "healthy-cocoa-leaf": (60, 190, 80)}


def make(path: Path, ann: Path, titles, rng: random.Random, size=(320, 240)):
    base = np.zeros((size[1], size[0], 3), dtype=np.float32)
    for t in titles:
        base += np.array(TINT[t], dtype=np.float32) / len(titles)
    noise = np.random.default_rng(rng.randrange(10**9)).normal(0, 25, base.shape)
    Image.fromarray(np.clip(base + noise, 0, 255).astype(np.uint8)).save(path, "JPEG", quality=90)
    objs = [{"classTitle": t, "geometryType": "rectangle", "points": {"exterior": [[10, 10], [100, 100]], "interior": []}} for t in titles]
    ann.write_text(json.dumps({"size": {"height": size[1], "width": size[0]}, "tags": [], "objects": objs}), encoding="utf-8")


def make_voc(dst: Path, per_class: int, seed: int):
    """Même idée mais au format « photos + .xml » rangé en un dossier par classe, avec les pièges
    rencontrés dans le vrai jeu : copies « (1) », fichiers d'un même groupe (UUID-x_y_z), doublon
    contradictoire entre deux classes, et contradiction dossier/xml."""
    import shutil
    import uuid
    rng = random.Random(seed)
    folders = {"anthracnose_01": "anthracnose-leaf", "cssvd_01": "cocoa-swollen-shoot-virus-leaf", "healthy_01": "healthy-cocoa-leaf"}
    def xml(path, names):
        objs = "".join(f"<object><name>{n}</name><bndbox><xmin>1</xmin><ymin>1</ymin><xmax>9</xmax><ymax>9</ymax></bndbox></object>" for n in names)
        path.write_text(f"<annotation><filename>{path.stem}.jpeg</filename>{objs}</annotation>", encoding="utf-8")
    def item(img, xmlp, names):
        tmp = img.with_suffix(".tmpjson")
        make(img, tmp, names, rng)
        tmp.unlink()
        xml(xmlp, names)
    made = {}
    for folder, title in folders.items():
        d = dst / folder
        d.mkdir(parents=True, exist_ok=True)
        k = 0
        while k < per_class:
            u = str(uuid.UUID(int=rng.getrandbits(128))).upper()
            for part in range(rng.choice([1, 1, 2, 3])):  # un groupe = 1 à 3 fichiers du même UUID
                if k >= per_class:
                    break
                stem = f"{u}-{part}_{rng.randint(1,9)}_{rng.randint(1,60)}"
                item(d / f"{stem}.jpeg", d / f"{stem}.xml", [title])
                made.setdefault(folder, []).append(d / f"{stem}.jpeg")
                k += 1
    c = dst / "cssvd_01"
    h = dst / "healthy_01"
    # copie exacte « (1) » du même dossier
    src = made["cssvd_01"][0]
    shutil.copy(src, c / f"{src.stem} (1).jpeg"); shutil.copy(src.with_suffix(".xml"), c / f"{src.stem} (1).xml")
    # même photo dans deux classes différentes (doublon contradictoire)
    src = made["healthy_01"][0]
    shutil.copy(src, c / "contradictoire.jpeg"); xml(c / "contradictoire.xml", ["cocoa-swollen-shoot-virus-leaf"])
    # contradiction dossier healthy / objets anthracnose
    item(h / "conflit.jpeg", h / "conflit.xml", ["anthracnose-leaf"])
    # xml sans objet : le dossier sert d'étiquette
    item(h / "sans_objet.jpeg", h / "sans_objet.xml", [])
    print(f"Faux jeu VOC créé dans {dst}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dst", default="fake_dataset")
    ap.add_argument("--per-class", type=int, default=40)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--format", choices=["supervisely", "voc"], default="supervisely")
    args = ap.parse_args()
    if args.format == "voc":
        return make_voc(Path(args.dst), args.per_class, args.seed)
    rng = random.Random(args.seed)
    ds = Path(args.dst) / "ds1"
    (ds / "img").mkdir(parents=True, exist_ok=True)
    (ds / "ann").mkdir(parents=True, exist_ok=True)
    i = 0
    for title in TINT:
        for _ in range(args.per_class):
            i += 1
            make(ds / "img" / f"img_{i:04d}.jpg", ds / "ann" / f"img_{i:04d}.jpg.json", [title], rng)
    # quelques photos « mélangées » et une photo sans objet, pour tester ces cas
    for _ in range(3):
        i += 1
        make(ds / "img" / f"img_{i:04d}.jpg", ds / "ann" / f"img_{i:04d}.jpg.json", ["healthy-cocoa-leaf", "cocoa-swollen-shoot-virus-leaf"], rng)
    i += 1
    make(ds / "img" / f"img_{i:04d}.jpg", ds / "ann" / f"img_{i:04d}.jpg.json", [], rng)
    print(f"{i} fausses images créées dans {ds}")


if __name__ == "__main__":
    main()
