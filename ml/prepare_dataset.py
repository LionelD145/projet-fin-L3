"""Transforme le jeu de données annoté (cadres autour des zones) en un jeu de PHOTOS ÉTIQUETÉES
(une étiquette par photo), réparti en train / val / test.

Le jeu KaraAgro AI Cocoa est annoté pour de la DÉTECTION d'objets (des cadres). L'application, elle,
reçoit UNE photo et doit répondre par UNE étiquette. Il faut donc déduire l'étiquette de chaque photo.
Règles utilisées (ce sont des CHOIX, à écrire dans le mémoire) :

  1. Les classes des objets annotés dans le .xml servent d'abord :
         au moins un objet « swollen shoot / cssvd »  -> cssvd
         sinon au moins un objet « anthracnose »       -> anthracnose
         sinon objets « sain » uniquement              -> healthy
  2. Si le .xml ne contient aucun objet reconnu, le NOM DU DOSSIER (cssvd_01, healthy_01...) sert d'étiquette.
  3. Si le dossier et le .xml se contredisent (ex. dossier healthy, objets anthracnose) : photo EXCLUE et comptée.
  4. Photos strictement identiques (même contenu) : une seule est gardée ; si elles portent des étiquettes
     différentes, toutes sont exclues.
  5. Le découpage train/val/test se fait par GROUPE de noms (hypothèse non vérifiée : les fichiers qui ne
     diffèrent que par le suffixe « -12_3_4 » ou « (1) » viennent de la même photo d'origine). Tous les
     fichiers d'un groupe vont dans le même sous-ensemble, pour limiter les fuites train -> test.

Formats lus : photos + .xml côte à côte (style Pascal VOC), ou Supervisely (img/ + ann/).
Lance d'abord inspect_dataset.py pour vérifier ce qui est détecté.

Utilisation :
    python prepare_dataset.py --src raw --dst data
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image, ImageOps

from inspect_dataset import IMG_EXT, group_key

PRIORITY = ["cssvd", "anthracnose", "healthy"]


def class_of(title: str) -> str | None:
    t = title.lower()
    if "swollen" in t or "cssvd" in t:
        return "cssvd"
    if "anthracnose" in t:
        return "anthracnose"
    if "healthy" in t or "sain" in t:
        return "healthy"
    return None


def pick(found: set[str]) -> str:
    return next(c for c in PRIORITY if c in found)


def collect_supervisely(d: Path, rows, unknown, skipped):
    for ann_file in sorted((d / "ann").glob("*.json")):
        img_file = d / "img" / ann_file.name[: -len(".json")]
        if not img_file.exists():
            skipped["image_absente"] += 1
            continue
        try:
            data = json.loads(ann_file.read_text(encoding="utf-8"))
        except Exception:
            skipped["annotation_illisible"] += 1
            continue
        found = set()
        for obj in data.get("objects", []):
            c = class_of(obj.get("classTitle", ""))
            if c is None:
                unknown[obj.get("classTitle", "?")] += 1
            else:
                found.add(c)
        if not found:
            skipped["sans_objet_reconnu"] += 1
            continue
        rows.append({"src": str(img_file), "label": pick(found), "mixed": len(found) > 1, "classes": sorted(found), "folder": ""})


def collect_voc(root: Path, d: Path, files: list[str], rows, unknown, skipped):
    rel = d.relative_to(root)
    folder_name = rel.parts[0] if rel.parts else ""
    folder_class = class_of(folder_name)
    for name in sorted(files):
        p = d / name
        if p.suffix.lower() not in IMG_EXT:
            continue
        x = p.with_suffix(".xml")
        found: set[str] = set()
        if x.exists():
            try:
                for o in ET.parse(x).getroot().iter("object"):
                    n = (o.findtext("name") or "?").strip()
                    c = class_of(n)
                    if c is None:
                        unknown[n] += 1
                    else:
                        found.add(c)
            except Exception:
                skipped["xml_illisible"] += 1
        else:
            skipped["xml_absent"] += 1
        if found and folder_class and folder_class not in found:
            skipped["conflit_dossier_xml"] += 1
            continue
        if not found:
            if folder_class is None:
                skipped["sans_etiquette"] += 1
                continue
            found = {folder_class}
            skipped["etiquette_prise_du_dossier"] += 1  # information, pas une exclusion
        rows.append({"src": str(p), "label": pick(found), "mixed": len(found) > 1, "classes": sorted(found), "folder": folder_name})


def collect(src: Path):
    rows, unknown, skipped = [], Counter(), Counter()
    for dirpath, dirnames, filenames in os.walk(src):
        d = Path(dirpath)
        if "img" in dirnames and "ann" in dirnames:
            collect_supervisely(d, rows, unknown, skipped)
        elif any(f.lower().endswith(".xml") for f in filenames):
            collect_voc(src, d, filenames, rows, unknown, skipped)
    return rows, unknown, skipped


def file_md5(path: str) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def dedupe(rows, skipped):
    by_hash = defaultdict(list)
    for r in sorted(rows, key=lambda r: r["src"]):
        by_hash[file_md5(r["src"])].append(r)
    kept = []
    for group in by_hash.values():
        if len({r["label"] for r in group}) > 1:
            skipped["doublon_etiquettes_contradictoires"] += len(group)
            continue
        kept.append(group[0])
        skipped["doublon_exact_retire"] += len(group) - 1
    return sorted(kept, key=lambda r: r["src"])


def split_by_group(rows, val, test, seed):
    """Retourne {id_ligne: split}. Un groupe entier va dans un seul sous-ensemble."""
    rng = random.Random(seed)
    groups = defaultdict(list)
    for i, r in enumerate(rows):
        groups[group_key(Path(r["src"]).stem)].append(i)
    by_label = defaultdict(list)
    for key, idx in groups.items():
        by_label[pick({rows[i]["label"] for i in idx})].append(key)
    assign = {}
    for label, keys in by_label.items():
        keys.sort()
        rng.shuffle(keys)
        total = sum(len(groups[k]) for k in keys)
        n_test = int(round(total * test)) if total >= 3 else 0
        n_val = int(round(total * val)) if total >= 3 else 0
        done = 0
        for k in keys:
            size = len(groups[k])
            if done < n_test:
                s = "test"
            elif done < n_test + n_val:
                s = "val"
            else:
                s = "train"
            for i in groups[k]:
                assign[i] = s
            done += size
    return assign, len(groups)


def convert(job):
    src, dst, max_side = job
    try:
        with Image.open(src) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((max_side, max_side), Image.LANCZOS)
            Path(dst).parent.mkdir(parents=True, exist_ok=True)
            im.save(dst, "JPEG", quality=90)
        return None
    except Exception as err:
        return f"{src}: {err}"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--src", required=True, help="dossier du jeu de données")
    ap.add_argument("--dst", default="data", help="dossier de sortie (défaut : data)")
    ap.add_argument("--val", type=float, default=0.1, help="part de validation (défaut 0.1)")
    ap.add_argument("--test", type=float, default=0.1, help="part de test (défaut 0.1)")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--max-side", type=int, default=512, help="plus grand côté après réduction (défaut 512)")
    ap.add_argument("--exclude-mixed", action="store_true", help="retire les photos qui mélangent plusieurs classes")
    ap.add_argument("--limit", type=int, default=0, help="(test) ne traiter que N photos par classe")
    ap.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    args = ap.parse_args()

    src, dst = Path(args.src), Path(args.dst)
    if not src.is_dir():
        sys.exit(f"Dossier introuvable : {src}")
    if dst.exists() and any(dst.iterdir()):
        sys.exit(f"Le dossier de sortie {dst} n'est pas vide : supprime-le ou choisis un autre nom (--dst).")

    rows, unknown, skipped = collect(src)
    if not rows:
        sys.exit("Aucune photo étiquetée trouvée. Format non reconnu : lance inspect_dataset.py et envoie sa sortie.")
    print(f"{len(rows)} photos étiquetées trouvées ; recherche des doublons exacts...")
    rows = dedupe(rows, skipped)

    n_mixed = sum(r["mixed"] for r in rows)
    if args.exclude_mixed:
        rows = [r for r in rows if not r["mixed"]]
    if args.limit:
        rng = random.Random(args.seed)
        kept, seen = [], Counter()
        shuffled = rows[:]
        rng.shuffle(shuffled)
        for r in shuffled:
            if seen[r["label"]] < args.limit:
                seen[r["label"]] += 1
                kept.append(r)
        rows = sorted(kept, key=lambda r: r["src"])

    assign, n_groups = split_by_group(rows, args.val, args.test, args.seed)

    jobs, manifest = [], []
    counts = defaultdict(Counter)
    idx_label = Counter()
    for i, r in enumerate(rows):
        label, split = r["label"], assign[i]
        name = f"{label}_{idx_label[label]:05d}.jpg"
        idx_label[label] += 1
        out = dst / split / label / name
        jobs.append((r["src"], str(out), args.max_side))
        manifest.append({"fichier": f"{split}/{label}/{name}", "source": r["src"], "label": label, "split": split,
                         "dossier": r["folder"], "groupe": group_key(Path(r["src"]).stem),
                         "melange": r["mixed"], "classes_annotees": "+".join(r["classes"])})
        counts[split][label] += 1

    print(f"{len(jobs)} photos à convertir (plus grand côté : {args.max_side}px) avec {args.workers} processus...")
    errors = []
    with ProcessPoolExecutor(max_workers=args.workers) as ex:
        for k, res in enumerate(ex.map(convert, jobs, chunksize=16), 1):
            if res:
                errors.append(res)
            if k % 500 == 0:
                print(f"  {k}/{len(jobs)}")

    dst.mkdir(parents=True, exist_ok=True)
    cols = ["fichier", "source", "label", "split", "dossier", "groupe", "melange", "classes_annotees"]
    with open(dst / "manifest.csv", "w", encoding="utf-8") as f:
        f.write(";".join(cols) + "\n")
        for m in manifest:
            f.write(";".join(str(m[k]) for k in cols) + "\n")

    report = {
        "graine": args.seed,
        "regle_etiquette": "objets du .xml (cssvd > anthracnose > healthy) ; à défaut le nom du dossier ; contradiction dossier/xml = exclue",
        "decoupage": f"par groupe de noms ({n_groups} groupes) — hypothèse « même photo d'origine » NON vérifiée",
        "photos_retenues": len(jobs),
        "photos_melangeant_plusieurs_classes": n_mixed,
        "melanges_exclus": bool(args.exclude_mixed),
        "repartition": {s: dict(c) for s, c in counts.items()},
        "ignorees_ou_notees": dict(skipped),
        "classes_non_reconnues": dict(unknown),
        "erreurs_de_conversion": errors[:20],
        "avertissements": [
            "Le regroupement par nom de fichier est une hypothèse. Deux photos du même plant prises à des instants "
            "différents ne sont PAS regroupées : des photos très semblables peuvent encore se trouver à la fois en "
            "entraînement et en test, et rendre les résultats trop optimistes. À écrire dans les limites du mémoire.",
            "Les photos viennent d'un jeu de données précis (fermes d'un pays, une période). Les résultats ne "
            "disent rien de la performance sur d'autres régions ou d'autres téléphones.",
        ],
    }
    (dst / "dataset_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n=== Répartition ===")
    for s in ("train", "val", "test"):
        print(f"{s:6s}", dict(counts[s]))
    print(f"Groupes : {n_groups} | photos mélangeant plusieurs classes : {n_mixed}" + (" (exclues)" if args.exclude_mixed else " (conservées)"))
    if unknown:
        print("Noms d'objets non reconnus (ignorés) :", dict(unknown))
    if skipped:
        print("Écartées / notées :", dict(skipped))
    if errors:
        print(f"{len(errors)} erreurs de conversion (voir dataset_report.json)")
    print(f"\nTerminé. Rapport : {dst / 'dataset_report.json'}")


if __name__ == "__main__":
    main()
