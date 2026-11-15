"""Éléments communs aux scripts d'entraînement, d'évaluation et de service.

Trois classes au niveau de l'image (déduites des annotations du jeu de données) :
  cssvd       -> swollen shoot (Cacao Swollen Shoot Virus Disease)
  anthracnose -> une autre maladie, présente dans le jeu de données
  healthy     -> aucun signe annoté

Dans l'application, seule la classe "cssvd" signifie « suspicion de swollen shoot » et seule
« healthy » signifie « sain selon le modèle ». Toute autre étiquette (donc « anthracnose »)
devient « indéterminé » côté serveur Node.js : la version 1 ne couvre que le swollen shoot.
"""
from __future__ import annotations

import random
from pathlib import Path

CLASSES = ["anthracnose", "cssvd", "healthy"]  # ordre alphabétique = ordre d'ImageFolder
MEAN = (0.485, 0.456, 0.406)
STD = (0.229, 0.224, 0.225)
SUPPORTED_ARCHS = ("resnet18", "resnet50", "efficientnet_b0")
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def set_seed(seed: int) -> None:
    import numpy as np
    import torch

    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


def build_model(arch: str, num_classes: int, pretrained: bool):
    """Construit un réseau de reconnaissance d'images dont la dernière couche est remplacée."""
    import torch.nn as nn
    from torchvision import models

    if arch == "resnet18":
        model = models.resnet18(weights=models.ResNet18_Weights.DEFAULT if pretrained else None)
        model.fc = nn.Linear(model.fc.in_features, num_classes)
    elif arch == "resnet50":
        model = models.resnet50(weights=models.ResNet50_Weights.DEFAULT if pretrained else None)
        model.fc = nn.Linear(model.fc.in_features, num_classes)
    elif arch == "efficientnet_b0":
        model = models.efficientnet_b0(weights=models.EfficientNet_B0_Weights.DEFAULT if pretrained else None)
        model.classifier[1] = nn.Linear(model.classifier[1].in_features, num_classes)
    else:
        raise ValueError(f"Architecture inconnue : {arch}. Choix : {', '.join(SUPPORTED_ARCHS)}")
    return model


def eval_transform(img_size: int):
    from torchvision import transforms

    resize = int(round(img_size * 256 / 224))
    return transforms.Compose(
        [
            transforms.Resize(resize),
            transforms.CenterCrop(img_size),
            transforms.ToTensor(),
            transforms.Normalize(MEAN, STD),
        ]
    )


def train_transform(img_size: int):
    from torchvision import transforms

    return transforms.Compose(
        [
            transforms.RandomResizedCrop(img_size, scale=(0.5, 1.0)),
            transforms.RandomHorizontalFlip(),
            transforms.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.2),
            transforms.ToTensor(),
            transforms.Normalize(MEAN, STD),
        ]
    )


def load_checkpoint(path: str | Path, device):
    """Charge un modèle enregistré par train.py. Retourne (modèle en mode évaluation, métadonnées)."""
    import torch

    ckpt = torch.load(str(path), map_location=device, weights_only=False)
    model = build_model(ckpt["arch"], len(ckpt["classes"]), pretrained=False)
    model.load_state_dict(ckpt["state_dict"])
    model.to(device).eval()
    return model, ckpt


def pick_device(prefer_cpu: bool = False):
    import torch

    if not prefer_cpu and torch.cuda.is_available():
        return torch.device("cuda")
    return torch.device("cpu")


def confusion_matrix(y_true, y_pred, n_classes: int):
    import numpy as np

    cm = np.zeros((n_classes, n_classes), dtype=np.int64)
    for t, p in zip(y_true, y_pred):
        cm[int(t), int(p)] += 1
    return cm


def per_class_metrics(cm):
    """Précision, rappel et F1 par classe, à partir d'une matrice de confusion (lignes = vrai)."""
    import numpy as np

    tp = np.diag(cm).astype(float)
    pred_total = cm.sum(axis=0).astype(float)
    true_total = cm.sum(axis=1).astype(float)
    precision = np.divide(tp, pred_total, out=np.zeros_like(tp), where=pred_total > 0)
    recall = np.divide(tp, true_total, out=np.zeros_like(tp), where=true_total > 0)
    denom = precision + recall
    f1 = np.divide(2 * precision * recall, denom, out=np.zeros_like(tp), where=denom > 0)
    return precision, recall, f1
