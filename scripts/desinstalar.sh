#!/usr/bin/env bash
# Tira os serviços e o atalho do Notas. Não toca nas notas (~/Notas), na
# configuração, no rclone nem na cópia do Drive.
set -euo pipefail

PASTA_UNIDADES="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
PASTA_DADOS="${XDG_DATA_HOME:-$HOME/.local/share}"

systemctl --user disable --now notas.service notas-sync.timer 2>/dev/null || true
rm -f "$PASTA_UNIDADES/notas.service" "$PASTA_UNIDADES/notas-sync.service" "$PASTA_UNIDADES/notas-sync.timer"
systemctl --user daemon-reload
rm -f "$PASTA_DADOS/applications/notas.desktop"
rm -rf "$PASTA_DADOS/notas"

echo "Serviços e atalho removidos. Ficaram, intocados:"
echo "  - as notas: ${NOTAS_DIR:-$HOME/Notas}"
echo "  - a configuração: ${XDG_CONFIG_HOME:-$HOME/.config}/notas/notas.env"
echo "  - o rclone e o remoto do Drive (rclone config delete gdrive para esquecer o login)"
