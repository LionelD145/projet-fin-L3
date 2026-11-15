"""Regarde comment le jeu de données téléchargé est organisé, SANS rien modifier.

Utilisation :
    python inspect_dataset.py raw

Reconnaît deux formats :
  - photos + fichiers .xml côte à côte (style Pascal VOC), rangés dans des dossiers (cas de KaraAgro) ;
  - Supervisely (dossiers img/ et ann/ avec des .json).

Colle TOUT le résultat dans la conversation : cela permet d'adapter les scripts au lieu de deviner.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

IMG_EXT = {".jpg", ".jpeg", ".png"}


def group_key(stem: str) -> str:
    """Hypothèse (NON vérifiée) : les fichiers qui ne diffèrent que par le suffixe « -12_3_4 » ou « (1) »
    viennent de la même photo d'origine. On les garde ensemble dans un même groupe."""
    s = re.sub(r"\s*\(\d+\)$", "", stem)
    return re.sub(r"-\d+_\d+_\d+$", "", s)


def voc_names(xml_path: Path):
    try:
        root = ET.parse(xml_path).getroot()
    except Exception:
        return None
    return [(o.findtext("name") or "?").strip() for o in root.iter("object")]


def md5(path: Path) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def inspect_voc(root: Path, images: list[Path]) -> None:
    per_folder = defaultdict(lambda: Counter())
    names_global: Counter[str] = Counter()
    names_by_folder = defaultdict(Counter)
    no_xml, bad_xml, no_obj = Counter(), Counter(), Counter()
    first_xml = None
    for img in images:
        folder = str(img.parent.relative_to(root)) or "."
        per_folder[folder]["images"] += 1
        x = img.with_suffix(".xml")
        if not x.exists():
            no_xml[folder] += 1
            continue
        if first_xml is None:
            first_xml = x
        names = voc_names(x)
        if names is None:
            bad_xml[folder] += 1
            continue
        if not names:
            no_obj[folder] += 1
        for n in names:
            names_global[n] += 1
            names_by_folder[folder][n] += 1

    print("\nPar dossier :")
    for folder, c in sorted(per_folder.items()):
        print(f"  {folder:30s} {c['images']:5d} photos | sans .xml : {no_xml[folder]} | .xml illisibles : {bad_xml[folder]} | .xml sans objet : {no_obj[folder]}")
        for n, k in names_by_folder[folder].most_common(8):
            print(f"        objets « {n} » : {k}")
    print("\nObjets annotés (total) :")
    for n, k in names_global.most_common(20):
        print(f"  {k:7d}  {n}")

    # Noms de fichiers en double entre dossiers
    by_name = defaultdict(list)
    for img in images:
        by_name[img.name.lower()].append(str(img.parent.relative_to(root)) or ".")
    dup_names = {n: f for n, f in by_name.items() if len(f) > 1}
    print(f"\nNoms de fichiers présents dans plusieurs dossiers : {len(dup_names)}")
    for n, f in list(dup_names.items())[:5]:
        print("   ", n, "->", f)

    # Doublons exacts (même contenu)
    print("\nRecherche des photos strictement identiques (peut prendre une minute)...")
    by_hash = defaultdict(list)
    for img in images:
        by_hash[md5(img)].append(img)
    dups = [v for v in by_hash.values() if len(v) > 1]
    conflict = [v for v in dups if len({p.parent for p in v}) > 1]
    print(f"Groupes de photos identiques : {len(dups)} (photos en trop : {sum(len(v) - 1 for v in dups)})")
    print(f"  dont présentes dans des dossiers (classes) DIFFÉRENTS : {len(conflict)}")
    for v in conflict[:3]:
        print("   ", [str(p.relative_to(root)) for p in v])

    # Groupes par identifiant
    groups = Counter(group_key(img.stem) for img in images)
    sizes = Counter(groups.values())
    print(f"\nGroupes par identifiant de nom (hypothèse « même photo d'origine ») : {len(groups)} groupes pour {len(images)} photos")
    print("  taille du groupe -> nombre de groupes :", dict(sorted(sizes.items())[:10]))
    if first_xml:
        print(f"\nExemple de fichier .xml ({first_xml.name}) :")
        txt = first_xml.read_text(encoding="utf-8", errors="replace")
        print(txt[:1200] + (" ..." if len(txt) > 1200 else ""))


def inspect_supervisely(root: Path, ann_dirs: list[Path]) -> None:
    classes: Counter[str] = Counter()
    n_ann = n_no_obj = 0
    first_json = None
    for ann_dir in ann_dirs:
        for f in ann_dir.glob("*.json"):
            n_ann += 1
            first_json = first_json or f
            try:
                data = json.loads(f.read_text(encoding="utf-8"))
            except Exception as err:
                print("JSON illisible :", f, err)
                continue
            objs = data.get("objects", [])
            n_no_obj += 0 if objs else 1
            for o in objs:
                classes[o.get("classTitle", "?")] += 1
    print(f"\nFichiers d'annotations : {n_ann} (dont {n_no_obj} sans objet annoté)")
    for name, n in classes.most_common():
        print(f"   {n:7d}  {name}")
    if first_json:
        txt = first_json.read_text(encoding="utf-8")
        print(f"\nExemple ({first_json.name}) :\n" + txt[:900])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src", help="dossier du jeu de données")
    args = ap.parse_args()
    root = Path(args.src)
    if not root.is_dir():
        raise SystemExit(f"Dossier introuvable : {root}")

    ext_count: Counter[str] = Counter()
    images: list[Path] = []
    ann_dirs, zips = [], []
    n_files = 0
    for dirpath, _dirnames, filenames in os.walk(root):
        d = Path(dirpath)
        if d.name == "ann":
            ann_dirs.append(d)
        for f in filenames:
            n_files += 1
            ext = Path(f).suffix.lower()
            ext_count[ext] += 1
            if ext in IMG_EXT:
                images.append(d / f)
            if ext == ".zip":
                zips.append(d / f)

    print(f"\nDossier : {root}")
    print(f"Fichiers : {n_files}")
    print("Extensions :", dict(ext_count.most_common(10)))
    if zips:
        print("Archives .zip présentes (ignorées par les scripts) :", [z.name for z in zips])

    top = sorted(p for p in root.iterdir())
    print("\nContenu du dossier (niveau 1) :")
    for child in top[:30]:
        n = sum(1 for _ in child.rglob("*")) if child.is_dir() else ""
        print("  ", child.name + ("/" if child.is_dir() else ""), f"({n} éléments)" if n != "" else "")

    n_xml = ext_count.get(".xml", 0)
    if ann_dirs:
        print("\n=> Format Supervisely détecté.")
        inspect_supervisely(root, ann_dirs)
    elif n_xml:
        print("\n=> Format « photos + .xml » détecté.")
        top_level_with_images = {p.relative_to(root).parts[0] for p in images if len(p.relative_to(root).parts) > 1}
        if not top_level_with_images:
            print("ATTENTION : toutes les photos sont à la racine, sans sous-dossier par classe. "
                  "Si tu as fusionné les dossiers, des fichiers de même nom ont pu s'écraser. "
                  "Remets les dossiers séparés (un par archive .zip) avant de continuer.")
        inspect_voc(root, images)
    else:
        print("\n=> Format NON reconnu. Envoie cette sortie.")


if __name__ == "__main__":
    main()
