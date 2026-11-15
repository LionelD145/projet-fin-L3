"""Évalue un modèle entraîné sur des photos qu'il n'a JAMAIS vues (dossier test/), et écrit un rapport.

Utilisation :
    python evaluate.py --data data --model models/run1/best.pt --out models/run1/evaluation

À lancer UNE SEULE FOIS sur le jeu de test, quand le modèle est définitif. Si on règle le modèle
en regardant le test, le test n'est plus un vrai test et les chiffres deviennent trop optimistes.

Le rapport contient :
  - la matrice de confusion et les mesures par classe (précision, rappel, F1) ;
  - des intervalles de confiance à 95 % (méthode du « bootstrap ») : avec peu de photos, un chiffre
    seul est trompeur, l'intervalle dit à quel point il est incertain ;
  - la décision TELLE QUE L'APPLICATION LA PREND (seuil de prudence) : suspicion / sain / indéterminé.
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader
from torchvision import datasets

import common

APP_DECISIONS = ["suspicion_swollen_shoot", "sain_selon_modele", "indetermine"]


def app_decision(pred_class: str, score: float, min_score: float) -> str:
    """Même règle que le serveur Node.js (aiService.js)."""
    if score < min_score:
        return "indetermine"
    if pred_class == "cssvd":
        return "suspicion_swollen_shoot"
    if pred_class == "healthy":
        return "sain_selon_modele"
    return "indetermine"  # anthracnose ou autre : la version 1 ne couvre que le swollen shoot


def bootstrap_ci(values: np.ndarray, n_boot: int, rng: np.random.Generator):
    """Intervalle à 95 % de la moyenne de `values` (0/1)."""
    if len(values) == 0:
        return None
    means = [rng.choice(values, size=len(values), replace=True).mean() for _ in range(n_boot)]
    return float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))


def pct(x) -> str:
    return "n/a" if x is None else f"{100 * x:.1f} %"


def ci_str(value, ci) -> str:
    return "n/a" if value is None else f"{pct(value)} (IC 95 % : {pct(ci[0])} à {pct(ci[1])})"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default="data")
    ap.add_argument("--model", required=True)
    ap.add_argument("--split", default="test", choices=["test", "val"])
    ap.add_argument("--out", default=None, help="dossier du rapport (défaut : à côté du modèle)")
    ap.add_argument("--min-score", type=float, default=0.6, help="seuil de prudence de l'application (AI_MIN_SCORE)")
    ap.add_argument("--batch-size", type=int, default=32)
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--bootstrap", type=int, default=2000)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--cpu", action="store_true")
    args = ap.parse_args()

    device = common.pick_device(args.cpu)
    model, ckpt = common.load_checkpoint(args.model, device)
    classes = ckpt["classes"]
    ds = datasets.ImageFolder(Path(args.data) / args.split, transform=common.eval_transform(ckpt["img_size"]))
    if ds.classes != classes:
        raise SystemExit(f"Classes du dossier {ds.classes} différentes de celles du modèle {classes}")
    loader = DataLoader(ds, batch_size=args.batch_size, shuffle=False, num_workers=args.workers)

    probs = []
    with torch.no_grad():
        for images, _ in loader:
            probs.append(torch.softmax(model(images.to(device)), dim=1).cpu().numpy())
    probs = np.concatenate(probs)
    y_true = np.array([t for _, t in ds.samples])
    y_pred = probs.argmax(1)
    scores = probs.max(1)
    n = len(y_true)
    k = len(classes)

    cm = common.confusion_matrix(y_true, y_pred, k)
    precision, recall, f1 = common.per_class_metrics(cm)
    correct = (y_true == y_pred).astype(float)
    rng = np.random.default_rng(args.seed)
    acc_ci = bootstrap_ci(correct, args.bootstrap, rng)

    out = Path(args.out) if args.out else Path(args.model).parent / f"evaluation_{args.split}"
    out.mkdir(parents=True, exist_ok=True)

    # Prédictions photo par photo (utile pour comprendre les erreurs)
    with open(out / "predictions.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["fichier", "vrai", "predit", "score", "decision_application"])
        for (path, t), p, s in zip(ds.samples, y_pred, scores):
            w.writerow([Path(path).name, classes[t], classes[p], f"{s:.4f}", app_decision(classes[p], float(s), args.min_score)])
    with open(out / "confusion_matrix.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["vrai \\ prédit"] + classes)
        for i, c in enumerate(classes):
            w.writerow([c] + cm[i].tolist())

    # Décision de l'application selon la vraie classe
    decisions = np.array([app_decision(classes[p], float(s), args.min_score) for p, s in zip(y_pred, scores)])
    table = {c: {d: int(((y_true == i) & (decisions == d)).sum()) for d in APP_DECISIONS} for i, c in enumerate(classes)}

    metrics = {
        "modele": ckpt["model_version"], "architecture": ckpt["arch"], "jeu": args.split, "photos": n,
        "exactitude": float(correct.mean()), "exactitude_ic95": acc_ci,
        "f1_moyen": float(f1.mean()),
        "par_classe": {c: {"photos": int(cm[i].sum()), "precision": float(precision[i]), "rappel": float(recall[i]), "f1": float(f1[i])}
                       for i, c in enumerate(classes)},
        "seuil_prudence": args.min_score, "decisions_application": table,
        "torch": torch.__version__,
    }

    # Mesures qui comptent pour l'application (classe cssvd = swollen shoot)
    notes = []
    if "cssvd" in classes:
        ic = classes.index("cssvd")
        is_c = (y_true == ic)
        susp = (decisions == "suspicion_swollen_shoot")
        if is_c.sum():
            hit = susp[is_c].astype(float)
            metrics["rappel_suspicion"] = float(hit.mean())
            metrics["rappel_suspicion_ic95"] = bootstrap_ci(hit, args.bootstrap, rng)
            metrics["swollen_shoot_classe_sain"] = float((decisions[is_c] == "sain_selon_modele").mean())
        if (~is_c).sum():
            fa = susp[~is_c].astype(float)
            metrics["fausses_alertes"] = float(fa.mean())
            metrics["fausses_alertes_ic95"] = bootstrap_ci(fa, args.bootstrap, rng)

    (out / "metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8")

    # Rapport lisible en français
    L = []
    L.append(f"# Évaluation du modèle {ckpt['model_version']}\n")
    L.append(f"- Jeu évalué : **{args.split}** ({n} photos jamais vues pendant l'entraînement)")
    L.append(f"- Architecture : {ckpt['arch']} | meilleure époque : {ckpt['epoch']} | seuil de prudence de l'application : {args.min_score}\n")
    L.append("## Résultats globaux\n")
    L.append(f"- Exactitude : **{ci_str(metrics['exactitude'], acc_ci)}**")
    L.append(f"- F1 moyen des classes : {metrics['f1_moyen']:.3f}\n")
    L.append("## Par classe\n")
    L.append("| Classe | Photos | Précision | Rappel | F1 |\n|---|---|---|---|---|")
    for i, c in enumerate(classes):
        L.append(f"| {c} | {int(cm[i].sum())} | {pct(precision[i])} | {pct(recall[i])} | {f1[i]:.3f} |")
    L.append("\n*Rappel* : parmi les photos réellement de cette classe, la part que le modèle retrouve. "
             "*Précision* : parmi les photos que le modèle range dans cette classe, la part qui l'est vraiment.\n")
    L.append("## Matrice de confusion (lignes = vérité, colonnes = prédiction)\n")
    L.append("| vrai \\ prédit | " + " | ".join(classes) + " |\n|---|" + "---|" * k)
    for i, c in enumerate(classes):
        L.append(f"| {c} | " + " | ".join(str(v) for v in cm[i]) + " |")
    L.append("\n## Ce que l'application afficherait (avec le seuil de prudence)\n")
    L.append("| Vraie classe | Suspicion de swollen shoot | Aucun signe repéré | Indéterminé |\n|---|---|---|---|")
    for c in classes:
        r = table[c]
        L.append(f"| {c} | {r['suspicion_swollen_shoot']} | {r['sain_selon_modele']} | {r['indetermine']} |")
    if "rappel_suspicion" in metrics:
        L.append(f"\n- Photos de swollen shoot signalées « suspicion » : **{ci_str(metrics['rappel_suspicion'], metrics['rappel_suspicion_ic95'])}**")
        L.append(f"- Photos de swollen shoot que l'application déclarerait « aucun signe repéré » (cas manqués les plus graves) : **{pct(metrics['swollen_shoot_classe_sain'])}**")
    if "fausses_alertes" in metrics:
        L.append(f"- Photos SANS swollen shoot signalées « suspicion » (fausses alertes) : **{ci_str(metrics['fausses_alertes'], metrics['fausses_alertes_ic95'])}**")
    L.append("\n## Limites de cette évaluation (à reprendre dans le mémoire)\n")
    L.append("- Le test porte sur des photos du **même jeu de données** que l'entraînement. Si plusieurs photos montrent le même plant ou la même ferme, "
             "des photos très proches peuvent se trouver à la fois en entraînement et en test, ce qui rend les chiffres **trop optimistes**.")
    L.append("- Les résultats ne disent rien de la performance sur d'autres régions, d'autres saisons ou d'autres téléphones. "
             "Seul un essai sur des photos de terrain **de la zone visée** pourrait le dire.")
    L.append("- Le score est la probabilité fournie par le réseau pour la classe choisie. Elle n'est **pas calibrée** : "
             "un score de 0,9 ne signifie pas 90 % de chances que le plant soit malade.")
    L.append("- L'étiquette d'une photo est déduite des annotations (voir prepare_dataset.py) ; les photos mêlant plusieurs classes peuvent être ambiguës.")
    L.append(f"- Avec {n} photos, les intervalles de confiance ci-dessus montrent l'incertitude : un petit écart entre deux modèles n'est pas significatif.")
    (out / "rapport.md").write_text("\n".join(L) + "\n", encoding="utf-8")

    print("\n".join(L))
    print(f"\nFichiers écrits dans {out}")


if __name__ == "__main__":
    main()
