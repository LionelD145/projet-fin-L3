"""Mesure la FUITE entre entraînement et test : combien de photos de test ont une quasi-jumelle dans
l'entraînement (même feuille photographiée deux fois, copie recompressée, léger recadrage...).

Pourquoi : si le test contient des photos presque identiques à celles vues à l'entraînement, le modèle les
« reconnaît » au lieu de les « comprendre », et l'exactitude est trop belle.

Méthode : empreinte perceptuelle (dHash, 256 bits) de chaque photo ; distance de Hamming entre chaque photo
du test et TOUTES celles de l'entraînement. Une distance petite = photos presque identiques.
Le seuil « proche » est un CHOIX (défaut 20 bits sur 256, soit ~8 %) : regarde les paires affichées/images
produites pour juger toi-même ; une empreinte ne prouve pas à elle seule que deux photos sont la même.

Utilisation :
    python check_leakage.py --data data
    python check_leakage.py --data data --predictions models\\run1\\evaluation_test\\predictions.csv

Avec --predictions, le script compare l'exactitude du modèle sur les photos de test SANS jumelle proche
(test « propre ») et sur celles qui en ont une.
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np
from PIL import Image

POPCOUNT = np.array([bin(i).count("1") for i in range(256)], dtype=np.uint8)


def dhash(path: Path, size: int = 16) -> np.ndarray:
    with Image.open(path) as im:
        g = im.convert("L").resize((size + 1, size), Image.LANCZOS)
    a = np.asarray(g, dtype=np.int16)
    return np.packbits((a[:, 1:] > a[:, :-1]).flatten())  # 256 bits -> 32 octets


def hash_folder(folder: Path):
    files = sorted(p for p in folder.rglob("*.jpg"))
    return files, (np.stack([dhash(p) for p in files]) if files else np.zeros((0, 32), np.uint8))


def nearest(query: np.ndarray, ref: np.ndarray, chunk: int = 64):
    """Pour chaque ligne de `query`, distance minimale et indice de la photo la plus proche dans `ref`."""
    dist = np.empty(len(query), dtype=np.int32)
    idx = np.empty(len(query), dtype=np.int32)
    for s in range(0, len(query), chunk):
        x = query[s:s + chunk, None, :] ^ ref[None, :, :]
        d = POPCOUNT[x].sum(axis=2)
        idx[s:s + chunk] = d.argmin(axis=1)
        dist[s:s + chunk] = d.min(axis=1)
    return dist, idx


def contact_sheet(pairs, out: Path, thumb: int = 200):
    if not pairs:
        return
    w = thumb * 2 + 30
    sheet = Image.new("RGB", (w * 2, (thumb + 10) * ((len(pairs) + 1) // 2)), "white")
    for k, (a, b, d) in enumerate(pairs):
        cell = Image.new("RGB", (w, thumb + 10), "white")
        for j, p in enumerate((a, b)):
            with Image.open(p) as im:
                im = im.convert("RGB")
                im.thumbnail((thumb, thumb))
                cell.paste(im, (j * (thumb + 10), 0))
        sheet.paste(cell, ((k % 2) * w, (k // 2) * (thumb + 10)))
    sheet.save(out, quality=85)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default="data")
    ap.add_argument("--max-bits", type=int, default=20, help="distance (sur 256 bits) en dessous de laquelle deux photos sont dites « proches »")
    ap.add_argument("--predictions", default=None, help="predictions.csv écrit par evaluate.py (facultatif)")
    ap.add_argument("--out", default=None, help="dossier de sortie (défaut : <data>/fuite)")
    args = ap.parse_args()

    data = Path(args.data)
    out = Path(args.out) if args.out else data / "fuite"
    out.mkdir(parents=True, exist_ok=True)

    print("Calcul des empreintes...")
    f_train, h_train = hash_folder(data / "train")
    f_test, h_test = hash_folder(data / "test")
    f_val, h_val = hash_folder(data / "val")
    if not len(f_train) or not len(f_test):
        raise SystemExit("Dossiers train/ ou test/ vides : lance d'abord prepare_dataset.py")

    report = {"seuil_bits_sur_256": args.max_bits, "photos_train": len(f_train)}
    results = {}
    for name, files, h in (("test", f_test, h_test), ("val", f_val, h_val)):
        if not len(files):
            continue
        dist, idx = nearest(h, h_train)
        close = dist <= args.max_bits
        results[name] = (files, dist, idx, close)
        report[name] = {
            "photos": len(files),
            "avec_jumelle_proche_en_train": int(close.sum()),
            "part": round(float(close.mean()), 4),
            "distance_mediane_au_plus_proche": float(np.median(dist)),
            "paliers": {f"<= {b} bits": int((dist <= b).sum()) for b in (0, 5, 10, 20, 30, 40)},
        }

    files, dist, idx, close = results["test"]
    order = np.argsort(dist)
    with open(out / "paires_test_train.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["photo_test", "photo_train_la_plus_proche", "distance_bits", "proche"])
        for i in order:
            w.writerow([files[i].name, f_train[idx[i]].name, int(dist[i]), bool(close[i])])
    contact_sheet([(files[i], f_train[idx[i]], int(dist[i])) for i in order[:12]], out / "paires_les_plus_proches.jpg")

    # Test « propre » : mêmes mesures qu'evaluate.py, avec et sans jumelle proche
    if args.predictions:
        pred = {}
        with open(args.predictions, encoding="utf-8") as f:
            for row in csv.DictReader(f, delimiter=";"):
                pred[row["fichier"]] = row
        sel = [(pred[p.name], bool(c)) for p, c in zip(files, close) if p.name in pred]
        rng = np.random.default_rng(42)

        def ci(v):
            v = np.asarray(v, dtype=float)
            if not len(v):
                return None
            m = [rng.choice(v, size=len(v), replace=True).mean() for _ in range(2000)]
            return [round(float(np.percentile(m, 2.5)), 4), round(float(np.percentile(m, 97.5)), 4)]

        def measures(rows):
            acc = [r["vrai"] == r["predit"] for r in rows]
            sw = [r for r in rows if r["vrai"] == "cssvd"]
            other = [r for r in rows if r["vrai"] != "cssvd"]
            hit = [r["decision_application"] == "suspicion_swollen_shoot" for r in sw]
            miss = [r["decision_application"] == "sain_selon_modele" for r in sw]
            fa = [r["decision_application"] == "suspicion_swollen_shoot" for r in other]
            val = lambda v: round(float(np.mean(v)), 4) if len(v) else None
            return {
                "photos": len(rows), "exactitude": val(acc), "exactitude_ic95": ci(acc),
                "swollen_shoot_photos": len(sw), "rappel_suspicion": val(hit), "rappel_suspicion_ic95": ci(hit),
                "swollen_shoot_declare_aucun_signe": val(miss),
                "photos_sans_swollen_shoot": len(other), "fausses_alertes": val(fa), "fausses_alertes_ic95": ci(fa),
            }

        report["mesures"] = {
            "test_complet": measures([r for r, _ in sel]),
            "test_sans_jumelle_proche": measures([r for r, c in sel if not c]),
            "test_avec_jumelle_proche": measures([r for r, c in sel if c]),
        }
        with open(out / "test_propre.txt", "w", encoding="utf-8") as f:
            f.write("\n".join(p.name for p, c in zip(files, close) if not c) + "\n")

    (out / "fuite.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    t = report["test"]
    print(f"\n=== Fuite train -> test (seuil : {args.max_bits} bits sur 256) ===")
    print(f"Photos de test : {t['photos']} | avec une jumelle proche dans l'entraînement : {t['avec_jumelle_proche_en_train']} ({100 * t['part']:.1f} %)")
    print("Photos de test par distance au plus proche voisin :", t["paliers"])
    print("Distance médiane au plus proche voisin :", t["distance_mediane_au_plus_proche"], "bits (au hasard, deux photos différentes sont autour de 128)")
    if "mesures" in report:
        pc = lambda x: "n/a" if x is None else f"{100 * x:.1f} %"
        for nom, m in report["mesures"].items():
            print(f"\n--- {nom} ({m['photos']} photos) ---")
            print(f"  exactitude : {pc(m['exactitude'])}  IC 95 % : {m['exactitude_ic95']}")
            print(f"  swollen shoot ({m['swollen_shoot_photos']} photos) signalé « suspicion » : {pc(m['rappel_suspicion'])}  IC 95 % : {m['rappel_suspicion_ic95']}")
            print(f"  swollen shoot déclaré « aucun signe repéré » : {pc(m['swollen_shoot_declare_aucun_signe'])}")
            print(f"  fausses alertes ({m['photos_sans_swollen_shoot']} photos sans swollen shoot) : {pc(m['fausses_alertes'])}  IC 95 % : {m['fausses_alertes_ic95']}")
    print(f"\nFichiers dans {out} :")
    print("  fuite.json, paires_test_train.csv, paires_les_plus_proches.jpg (REGARDE-LA : ce sont les 12 paires test/train les plus proches)")


if __name__ == "__main__":
    main()