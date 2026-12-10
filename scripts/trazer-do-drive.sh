#!/usr/bin/env bash
# Traz do Drive para a pasta das notas tudo o que existe lá e não existe aqui,
# sem apagar nem sobrescrever nada local.
#
# Roda antes da primeira cópia de uma pasta nova (computador novo, pasta
# recriada, primeira conexão do Drive). A cópia normal é de um sentido só e
# apagaria do Drive as notas que ainda não estão aqui; trazendo-as antes, elas
# passam a estar.
#
# Saídas: 0 trouxe (ou não havia o que trazer); 1 não conseguiu ler o Drive.
set -uo pipefail

# shellcheck source=ambiente.sh
source "$(dirname "$(readlink -f "$0")")/ambiente.sh"

NOTAS_DIR="${NOTAS_DIR:-$HOME/Notas}"
NOTAS_REMOTO="${NOTAS_REMOTO:-gdrive:Notas}"
RCLONE="${RCLONE:-rclone}"

# Código de saída do rclone para "pasta não encontrada".
RCLONE_PASTA_NAO_ENCONTRADA=3

if ! command -v "$RCLONE" >/dev/null 2>&1; then
  echo "rclone não instalado: nada a trazer do Drive."
  exit 0
fi
if [[ "$NOTAS_REMOTO" == *:* ]] && ! "$RCLONE" listremotes 2>/dev/null | grep -qxF "${NOTAS_REMOTO%%:*}:"; then
  echo "Google Drive ainda não conectado: nada a trazer."
  exit 0
fi

"$RCLONE" lsf --max-depth 1 "$NOTAS_REMOTO" >/dev/null 2>&1
situacao_da_leitura=$?
if ((situacao_da_leitura == RCLONE_PASTA_NAO_ENCONTRADA)); then
  echo "Ainda não há notas no Drive."
  exit 0
fi
if ((situacao_da_leitura != 0)); then
  echo "Não foi possível ler $NOTAS_REMOTO (sem internet?)." >&2
  exit 1
fi

mkdir -p "$NOTAS_DIR"
if ! "$RCLONE" copy "$NOTAS_REMOTO" "$NOTAS_DIR" --ignore-existing --exclude ".*" --exclude ".*/**" --log-level ERROR; then
  echo "Falhou ao trazer as notas de $NOTAS_REMOTO." >&2
  exit 1
fi
echo "Notas do Drive trazidas para $NOTAS_DIR."
