"""Entraîne (« fine-tuning ») un réseau de reconnaissance d'images pré-entraîné sur les photos préparées.

Principe pour un débutant : on part d'un réseau qui sait déjà reconnaître des formes, des textures
et des couleurs (appris sur ImageNet), et on le réentraîne légèrement pour qu'il distingue nos trois
classes. C'est la méthode « transfer learning », celle de l'étude citée dans le mémoire (ResNet50).

Utilisation (depuis le dossier ml/) :
    python train.py --data data --out models/run1 --arch resnet50 --epochs 15

Le meilleur modèle (selon le score F1 moyen sur la validation) est enregistré dans <out>/best.pt.
Le jeu de TEST n'est jamais utilisé ici : il sert uniquement à evaluate.py, une seule fois, à la fin.
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import date
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader
from torchvision import datasets

import common


def run_epoch(model, loader, device, criterion, optimizer=None, scaler=None, use_amp=False):
    training = optimizer is not None
    model.train(training)
    total_loss, n = 0.0, 0
    y_true, y_pred = [], []
    with torch.set_grad_enabled(training):
        for images, labels in loader:
            images, labels = images.to(device, non_blocking=True), labels.to(device, non_blocking=True)
            with torch.autocast(device_type=device.type, enabled=use_amp):
                logits = model(images)
                loss = criterion(logits, labels)
            if training:
                optimizer.zero_grad(set_to_none=True)
                if scaler is not None:
                    scaler.scale(loss).backward()
                    scaler.step(optimizer)
                    scaler.update()
                else:
                    loss.backward()
                    optimizer.step()
            total_loss += loss.item() * images.size(0)
            n += images.size(0)
            y_true.extend(labels.cpu().tolist())
            y_pred.extend(logits.argmax(1).cpu().tolist())
    return total_loss / max(n, 1), np.array(y_true), np.array(y_pred)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default="data", help="dossier produit par prepare_dataset.py")
    ap.add_argument("--out", default="models/run1", help="dossier de sortie")
    ap.add_argument("--arch", default="resnet50", choices=common.SUPPORTED_ARCHS)
    ap.add_argument("--epochs", type=int, default=15)
    ap.add_argument("--batch-size", type=int, default=32, help="baisse à 16 ou 8 si la carte manque de mémoire")
    ap.add_argument("--lr", type=float, default=1e-4)
    ap.add_argument("--img-size", type=int, default=224)
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--patience", type=int, default=5, help="arrêt si la validation ne progresse plus pendant N époques")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--no-pretrained", action="store_true", help="(test seulement) ne pas charger les poids ImageNet")
    ap.add_argument("--cpu", action="store_true", help="forcer le processeur")
    ap.add_argument("--no-class-weights", action="store_true", help="désactive la pondération des classes rares")
    args = ap.parse_args()

    common.set_seed(args.seed)
    device = common.pick_device(args.cpu)
    data = Path(args.data)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    train_ds = datasets.ImageFolder(data / "train", transform=common.train_transform(args.img_size))
    val_ds = datasets.ImageFolder(data / "val", transform=common.eval_transform(args.img_size))
    if train_ds.classes != val_ds.classes:
        raise SystemExit(f"Classes différentes entre train {train_ds.classes} et val {val_ds.classes}")
    classes = train_ds.classes
    print(f"Classes : {classes} | train : {len(train_ds)} photos | val : {len(val_ds)} photos | appareil : {device}")
    if device.type == "cuda":
        print("Carte :", torch.cuda.get_device_name(0), "| capacité", torch.cuda.get_device_capability(0))

    pin = device.type == "cuda"
    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True, num_workers=args.workers,
                              pin_memory=pin, persistent_workers=args.workers > 0)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False, num_workers=args.workers,
                            pin_memory=pin, persistent_workers=args.workers > 0)

    model = common.build_model(args.arch, len(classes), pretrained=not args.no_pretrained).to(device)

    counts = np.bincount([t for _, t in train_ds.samples], minlength=len(classes)).astype(float)
    if args.no_class_weights:
        weights = None
    else:
        weights = torch.tensor(counts.sum() / (len(classes) * np.maximum(counts, 1)), dtype=torch.float32, device=device)
        print("Poids des classes :", dict(zip(classes, [round(float(w), 3) for w in weights.cpu()])))
    criterion = nn.CrossEntropyLoss(weight=weights)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs)

    # Précision mixte (plus rapide) uniquement sur les cartes récentes (capacité >= 7.0).
    # La GTX 1080 (capacité 6.1) n'en tire aucun avantage : on reste en précision normale.
    use_amp = device.type == "cuda" and torch.cuda.get_device_capability(0)[0] >= 7
    scaler = torch.amp.GradScaler("cuda") if use_amp else None

    history, best_f1, bad_epochs = [], -1.0, 0
    model_version = f"{args.arch}-{date.today().isoformat()}"
    t0 = time.time()
    for epoch in range(1, args.epochs + 1):
        tr_loss, tr_true, tr_pred = run_epoch(model, train_loader, device, criterion, optimizer, scaler, use_amp)
        va_loss, va_true, va_pred = run_epoch(model, val_loader, device, criterion, None, None, use_amp)
        scheduler.step()

        cm = common.confusion_matrix(va_true, va_pred, len(classes))
        _, rec, f1 = common.per_class_metrics(cm)
        acc = float((va_true == va_pred).mean())
        macro_f1 = float(f1.mean())
        row = {"epoch": epoch, "train_loss": round(tr_loss, 4), "train_acc": round(float((tr_true == tr_pred).mean()), 4),
               "val_loss": round(va_loss, 4), "val_acc": round(acc, 4), "val_macro_f1": round(macro_f1, 4),
               "val_recall": {c: round(float(r), 4) for c, r in zip(classes, rec)},
               "seconds": round(time.time() - t0)}
        history.append(row)
        print(f"Époque {epoch:2d}/{args.epochs} | perte train {tr_loss:.3f} val {va_loss:.3f} | "
              f"exactitude val {acc:.3f} | F1 moyen val {macro_f1:.3f} | {row['seconds']} s")

        if macro_f1 > best_f1:
            best_f1, bad_epochs = macro_f1, 0
            torch.save({"state_dict": model.state_dict(), "arch": args.arch, "classes": classes,
                        "img_size": args.img_size, "model_version": model_version,
                        "val_macro_f1": macro_f1, "epoch": epoch, "args": vars(args),
                        "torch": torch.__version__}, out / "best.pt")
        else:
            bad_epochs += 1
            if bad_epochs >= args.patience:
                print(f"Arrêt anticipé : pas de progrès depuis {args.patience} époques.")
                break

    (out / "history.json").write_text(json.dumps(history, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nTerminé en {round(time.time() - t0)} s. Meilleur F1 moyen en validation : {best_f1:.3f}")
    print(f"Modèle : {out / 'best.pt'}")
    print("Étape suivante : python evaluate.py --data data --model", out / "best.pt")


if __name__ == "__main__":
    main()
