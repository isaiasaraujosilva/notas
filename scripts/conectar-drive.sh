#!/usr/bin/env bash
# Liga o rclone à sua conta Google (uma vez só) e faz a primeira cópia.
#
#   scripts/conectar-drive.sh               conecta, se ainda não estiver
#   scripts/conectar-drive.sh --reconectar  refaz o login (acesso expirado ou revogado)
#
# A permissão pedida é a "drive.file": o rclone vê e altera só os arquivos que
# ele mesmo criou no seu Drive (a pasta Notas), nada do resto.
set -euo pipefail

PASTA_SCRIPTS="$(dirname "$(readlink -f "$0")")"
# shellcheck source=ambiente.sh
source "$PASTA_SCRIPTS/ambiente.sh"

RCLONE="${RCLONE:-rclone}"
NOTAS_REMOTO="${NOTAS_REMOTO:-gdrive:Notas}"
nome_remoto="${NOTAS_REMOTO%%:*}"
pasta_no_drive="${NOTAS_REMOTO#*:}"

if "$RCLONE" listremotes | grep -qxF "$nome_remoto:"; then
  if [[ "${1:-}" == "--reconectar" ]]; then
    echo "Vai abrir o navegador para você entrar de novo na conta Google."
    "$RCLONE" config reconnect "$nome_remoto:"
  else
    echo "O Google Drive já está conectado (remoto \"$nome_remoto\")."
    echo "Para refazer o login: $0 --reconectar"
  fi
else
  echo "Vai abrir o navegador para você entrar na conta Google e autorizar o rclone."
  echo "Permissão pedida: só os arquivos que o próprio rclone criar no seu Drive."
  "$RCLONE" config create "$nome_remoto" drive scope=drive.file
fi

# Se o Drive já tem notas (de outro computador, de antes de a pasta ser
# recriada), elas descem primeiro; senão a cópia, que é de um sentido só, as
# apagaria de lá.
echo
echo "Trazendo do Drive as notas que já estiverem lá…"
if ! "$PASTA_SCRIPTS/trazer-do-drive.sh"; then
  echo "Não consegui ler o Drive; nada foi copiado. Tente de novo com internet." >&2
  exit 1
fi

echo
echo "Copiando as notas para o Drive…"
if "$PASTA_SCRIPTS/sincronizar.sh"; then
  echo "Pronto: as notas estão em Meu Drive/$pasta_no_drive."
else
  echo "A cópia falhou. Veja ${NOTAS_ESTADO_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/notas}/sincronizacao.log" >&2
  exit 1
fi
