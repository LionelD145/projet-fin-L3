"""Vérifie que PyTorch voit ta carte graphique ET sait s'en servir.

Lance-le juste après l'installation :   python check_gpu.py

Pourquoi ce test ? PyTorch peut « voir » une GTX 1080 sans pouvoir calculer dessus si la version
installée ne contient plus le code pour cette génération de cartes (Pascal). Dans ce cas on
obtiendrait une erreur obscure au milieu de l'entraînement : ce script la révèle tout de suite.
"""
import sys

import torch

print("PyTorch :", torch.__version__)
try:
    import torchvision
    print("torchvision :", torchvision.__version__)
except Exception as err:
    print("torchvision absent ou cassé :", err)
print("Version CUDA de PyTorch :", torch.version.cuda)

if not torch.cuda.is_available():
    print("\nRésultat : AUCUNE carte utilisable. L'entraînement serait très lent (processeur).")
    print("Vérifie : pilote NVIDIA à jour, et installation avec --index-url .../whl/cu126 (voir README).")
    sys.exit(1)

name = torch.cuda.get_device_name(0)
cap = torch.cuda.get_device_capability(0)
mem = torch.cuda.get_device_properties(0).total_memory / 1024**3
print(f"Carte : {name} | capacité {cap[0]}.{cap[1]} | mémoire {mem:.1f} Go")
print("Architectures prises en charge par cette version de PyTorch :", torch.cuda.get_arch_list())

try:
    a = torch.randn(2048, 2048, device="cuda")
    b = (a @ a).sum().item()
    conv = torch.nn.Conv2d(3, 8, 3).cuda()
    conv(torch.randn(2, 3, 64, 64, device="cuda")).sum().item()
    torch.cuda.synchronize()
    print("\nRésultat : OK, la carte calcule correctement.")
except Exception as err:
    print("\nRésultat : ÉCHEC du calcul sur la carte :", err)
    print("Cette version de PyTorch ne gère probablement pas ta carte : réinstalle la version cu126 (voir README).")
    sys.exit(1)
