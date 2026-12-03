#!/bin/bash
set -e

mkdir -p /workspace/.local/bin

# Toujours télécharger la dernière version.
# yt-dlp_linux est autonome (Python embarqué) : le zipapp "yt-dlp" exige
# Python >= 3.11, or l'image Koyeb n'a que Python 3.10.
# En cas d'échec du téléchargement, le bot démarre quand même (seuls dl/mp3 en pâtissent).
if curl -fL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux \
        -o /workspace/.local/bin/yt-dlp; then
  chmod +x /workspace/.local/bin/yt-dlp
else
  echo "[install] échec du téléchargement de yt-dlp"
fi

export PATH="/workspace/.local/bin:$PATH"

# Vérifie la version (visible dans les logs Koyeb)
yt-dlp --version || true

node src/index.js