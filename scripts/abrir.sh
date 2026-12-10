#!/usr/bin/env bash
# Abre o Notas numa janela própria do Chrome. É o que o atalho do menu roda.
#
# Perfil do Chrome separado (~/.local/share/notas/chrome) por dois motivos: o
# --class=Notas só vale com um perfil próprio (é ele que agrupa a janela sob o
# ícone do Notas na doca), e a janela das notas não carrega as extensões do
# seu navegador do dia a dia.
set -euo pipefail

# shellcheck source=ambiente.sh
source "$(dirname "$(readlink -f "$0")")/ambiente.sh"

endereco="http://127.0.0.1:${NOTAS_PORTA:-4747}/"
navegador="${NOTAS_NAVEGADOR:-google-chrome}"
perfil="${XDG_DATA_HOME:-$HOME/.local/share}/notas/chrome"

avisar() {
  if command -v notify-send >/dev/null; then
    notify-send --app-name=Notas "Notas" "$1"
  fi
  echo "$1" >&2
}

systemctl --user start notas.service || true
for tentativa in $(seq 1 50); do
  curl -fsS -o /dev/null "$endereco" 2>/dev/null && break
  sleep 0.1
done
if ! curl -fsS -o /dev/null "$endereco"; then
  avisar "O servidor do Notas não subiu. Veja: journalctl --user -u notas -n 50"
  exit 1
fi

exec "$navegador" --app="$endereco" --class=Notas --user-data-dir="$perfil" \
  --no-first-run --no-default-browser-check
