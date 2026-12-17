import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time

# Dossier du projet = là où se trouve ce fichier (lancer.py doit être à la racine)
RACINE = os.path.dirname(os.path.abspath(__file__))

# ================= À ADAPTER =================
SERVICES = [
    {
        "nom": "IA Python",
        "dossier": os.path.join(RACINE, "ml"),
        "commande": [r"venv\Scripts\python.exe", "serve.py",
                     "--model", r"models\run1\best.pt", "--port", "8001"],
        "env": {"SERVICE_API_KEY": "lionelcopagriaza2026"},
        "port": 8001,
        "attente": 180,   # secondes max (le chargement du modèle peut être long)
    },
    {
        "nom": "Back Node",
        "dossier": os.path.join(RACINE, "backend"),
        "commande": ["npm", "start"],   # vérifie "scripts" dans backend\package.json
        "port": 4000,                   # vérifie PORT dans backend\.env
        "attente": 60,
    },
    {
        "nom": "Front",
        "dossier": os.path.join(RACINE, "frontend"),
        "commande": ["npm", "run", "dev"],
        "port": 5173,                   # vérifie le port dans vite.config.js (5173 par défaut)
        "attente": 60,
    },
]

# Le tunnel pointe sur le front uniquement
PORT_PUBLIC = 5173
# ============================================

try:
    import qrcode
except ImportError:
    subprocess.check_call([sys.executable, "-m", "pip", "install", "qrcode[pil]"])
    import qrcode

processus = []


def port_ouvert(port):
    # "localhost" teste IPv4 et IPv6 (Node écoute parfois seulement en IPv6)
    try:
        with socket.create_connection(("localhost", port), timeout=1):
            return True
    except OSError:
        return False


def arreter(proc):
    if proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        proc.terminate()


def tout_arreter():
    print("\nArrêt de tous les services...")
    for p in reversed(processus):
        arreter(p)


def vider(flux):
    # Évite que cloudflared se bloque si ses logs ne sont pas lus
    for _ in flux:
        pass


def lancer_service(s):
    dossier_logs = os.path.join(RACINE, "logs")
    os.makedirs(dossier_logs, exist_ok=True)
    nom_log = s["nom"].replace(" ", "_") + ".log"
    log = open(os.path.join(dossier_logs, nom_log), "w", encoding="utf-8")
    print(f"- Démarrage : {s['nom']} (port {s['port']})...")
    p = subprocess.Popen(
        s["commande"], cwd=s["dossier"], shell=(os.name == "nt"),
        env={**os.environ, **s.get("env", {})},
        stdout=log, stderr=subprocess.STDOUT,
    )
    processus.append(p)

    debut = time.time()
    while time.time() - debut < s["attente"]:
        if p.poll() is not None:
            print(f"  ERREUR : {s['nom']} s'est arrêté. Regarde logs\\{nom_log}")
            return False
        if port_ouvert(s["port"]):
            print(f"  OK : {s['nom']} est prêt.")
            return True
        time.sleep(1)
    print(f"  ERREUR : {s['nom']} ne répond pas sur le port {s['port']}.")
    return False


def main():
    print("=== Lancement de l'application ===")
    for s in SERVICES:
        if not lancer_service(s):
            tout_arreter()
            input("Appuie sur Entrée pour fermer...")
            return

    print("- Ouverture du tunnel Cloudflare...")
    exe = shutil.which("cloudflared")
    local = os.path.join(RACINE, "cloudflared.exe")
    if not exe and os.path.exists(local):
        exe = local
    if not exe:
        print("ERREUR : cloudflared est introuvable.")
        print("Installe-le avec : winget install Cloudflare.cloudflared")
        print("puis FERME ce terminal et ouvre-en un nouveau.")
        tout_arreter()
        input("Appuie sur Entrée pour fermer...")
        return
    tunnel = subprocess.Popen(
        [exe, "tunnel", "--url", f"http://localhost:{PORT_PUBLIC}"],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    )
    processus.append(tunnel)

    url = None
    for ligne in tunnel.stdout:
        m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", ligne)
        if m:
            url = m.group(0)
            break
    if not url:
        print("Impossible d'obtenir le lien. cloudflared est-il installé ?")
        tout_arreter()
        input("Appuie sur Entrée pour fermer...")
        return
    threading.Thread(target=vider, args=(tunnel.stdout,), daemon=True).start()

    chemin_qr = os.path.join(RACINE, "qr.png")
    qrcode.make(url).save(chemin_qr)
    qr = qrcode.QRCode()
    qr.add_data(url)
    qr.print_ascii(invert=True)
    if os.name == "nt":
        os.startfile(chemin_qr)

    print(f"\nLien public : {url}")
    print("QR code enregistré dans qr.png")
    print("Ctrl+C pour tout arrêter.\n")

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        tout_arreter()


if __name__ == "__main__":
    main()