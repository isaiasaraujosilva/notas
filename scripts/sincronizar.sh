#!/usr/bin/env bash
# Copia a pasta das notas para o Google Drive, num sentido só (o computador
# manda), e grava o resultado em sincronizacao.json para a tela mostrar.
#
# Saídas: 0 copiou; 1 falhou; 3 Drive não configurado; 4 pasta sem a marca;
#         5 a cópia apagaria mais que NOTAS_MAX_APAGAR arquivos e não foi feita.
# Variáveis (todas opcionais; ver ~/.config/notas/notas.env):
#   NOTAS_DIR          pasta das notas            (padrão ~/Notas)
#   NOTAS_REMOTO       destino no rclone          (padrão gdrive:Notas)
#   NOTAS_MAX_APAGAR   máximo de exclusões no Drive por cópia (padrão 50)
#   NOTAS_ESTADO_DIR   onde gravar situação, log e trava
#   RCLONE             caminho do rclone
set -uo pipefail

# shellcheck source=ambiente.sh
source "$(dirname "$(readlink -f "$0")")/ambiente.sh"

NOTAS_DIR="${NOTAS_DIR:-$HOME/Notas}"
NOTAS_REMOTO="${NOTAS_REMOTO:-gdrive:Notas}"
NOTAS_MAX_APAGAR="${NOTAS_MAX_APAGAR:-50}"
NOTAS_ESTADO_DIR="${NOTAS_ESTADO_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/notas}"
RCLONE="${RCLONE:-rclone}"

# Limite inválido vira o padrão, em vez de quebrar a conta mais abaixo.
[[ "$NOTAS_MAX_APAGAR" =~ ^[0-9]+$ ]] || NOTAS_MAX_APAGAR=50

ARQUIVO_SITUACAO="$NOTAS_ESTADO_DIR/sincronizacao.json"
ARQUIVO_LOG="$NOTAS_ESTADO_DIR/sincronizacao.log"
ARQUIVO_TRAVA="$NOTAS_ESTADO_DIR/sincronizacao.lock"

mkdir -p "$NOTAS_ESTADO_DIR"

# Uma linha de texto vira string JSON: escapa \ e ", tira controles.
texto_json() {
  printf '%s' "$1" | tr -d '\000-\037' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

# gravar_situacao <ok|erro|nao-configurado> <mensagem>
gravar_situacao() {
  local temporario
  temporario="$(mktemp "$NOTAS_ESTADO_DIR/.sincronizacao.XXXXXX")"
  printf '{"estado":"%s","quando":"%s","mensagem":"%s"}\n' \
    "$1" "$(date --iso-8601=seconds)" "$(texto_json "$2")" >"$temporario"
  mv -f "$temporario" "$ARQUIVO_SITUACAO"
}

# Uma cópia por vez: o timer e o servidor podem pedir ao mesmo tempo.
exec 9>"$ARQUIVO_TRAVA"
if ! flock -w 300 9; then
  gravar_situacao erro "Outra sincronização não terminou em 5 minutos."
  exit 1
fi

if ! command -v "$RCLONE" >/dev/null 2>&1; then
  gravar_situacao nao-configurado "O rclone não está instalado. Rode scripts/instalar.sh."
  exit 3
fi

# Destino "nome:caminho" é um remoto do rclone e precisa estar configurado.
# Destino sem ":" é uma pasta local (usado nos testes).
if [[ "$NOTAS_REMOTO" == *:* ]]; then
  nome_remoto="${NOTAS_REMOTO%%:*}"
  if ! "$RCLONE" listremotes 2>/dev/null | grep -qxF "$nome_remoto:"; then
    gravar_situacao nao-configurado "Google Drive não conectado. Rode scripts/conectar-drive.sh."
    exit 3
  fi
fi

# Sem a marca, a pasta pode ter sumido ou estar vazia por acidente: copiar
# agora apagaria o Drive inteiro. Melhor não copiar nada.
if [[ ! -f "$NOTAS_DIR/.notas" ]]; then
  gravar_situacao erro "A pasta das notas ($NOTAS_DIR) está sem o arquivo .notas. Nada foi enviado, para não apagar o Drive."
  exit 4
fi

# --exclude ".*" e ".*/**": nada oculto vai (lixeira, marca, temporários).
# --track-renames: renomear vira mover no Drive, preservando o histórico.
# --drive-use-trash: o que sai do Drive fica 30 dias na lixeira de lá.
OPCOES_DA_COPIA=(
  --exclude ".*"
  --exclude ".*/**"
  --track-renames
  --drive-use-trash=true
  --log-level NOTICE
)

# A primeira linha de erro do log costuma trazer a causa (sem rede, token
# vencido); as seguintes são consequência dela.
gravar_falha_do_log() {
  local primeira_falha
  primeira_falha="$(grep -m 1 -E 'ERROR|CRITICAL|Fatal|Failed' "$ARQUIVO_LOG" | sed -E 's/^[0-9\/: ]+//')"
  gravar_situacao erro "${primeira_falha:-Falha no rclone; veja $ARQUIVO_LOG}"
}

# Simula antes e conta as exclusões que a cópia faria no Drive. O --max-delete
# sozinho não basta: ele apaga até o limite e só então para, e a rodada
# seguinte apaga mais um tanto, até esvaziar o Drive. Acima do limite, nada é
# copiado nem apagado, em nenhuma rodada, até alguém aumentar o limite à mão.
if ! "$RCLONE" sync "$NOTAS_DIR" "$NOTAS_REMOTO" "${OPCOES_DA_COPIA[@]}" --dry-run 2>"$ARQUIVO_LOG"; then
  gravar_falha_do_log
  exit 1
fi
exclusoes="$(grep -c ': Skipped delete as --dry-run is set' "$ARQUIVO_LOG")"
if ((exclusoes > NOTAS_MAX_APAGAR)); then
  gravar_situacao erro "A cópia apagaria $exclusoes arquivos no Drive (o limite é $NOTAS_MAX_APAGAR) e não foi feita. Se foi de propósito, rode: NOTAS_MAX_APAGAR=$exclusoes scripts/sincronizar.sh"
  exit 5
fi

# O --max-delete fica como segunda trava, para o caso de a pasta mudar entre a
# simulação e a cópia.
if "$RCLONE" sync "$NOTAS_DIR" "$NOTAS_REMOTO" "${OPCOES_DA_COPIA[@]}" --max-delete "$NOTAS_MAX_APAGAR" 2>"$ARQUIVO_LOG"; then
  gravar_situacao ok ""
  exit 0
fi
gravar_falha_do_log
exit 1
