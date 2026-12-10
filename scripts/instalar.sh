#!/usr/bin/env bash
# Instala o Notas para o usuário atual: rclone, dependências, configuração,
# pasta das notas, serviços do systemd e atalho no menu de aplicativos.
# Pode rodar de novo a qualquer momento (depois de atualizar o código, por
# exemplo): o que já existe é mantido e os serviços são reiniciados.
set -euo pipefail

PROJETO="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
PASTA_CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}/notas"
ARQUIVO_AMBIENTE="$PASTA_CONFIG/notas.env"
PASTA_UNIDADES="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
PASTA_DADOS="${XDG_DATA_HOME:-$HOME/.local/share}"
PASTA_BIN="$HOME/.local/bin"

passo() { printf '\n==> %s\n' "$*"; }
falhar() {
  printf 'ERRO: %s\n' "$*" >&2
  exit 1
}

# Pasta para downloads; some quando o script termina, com sucesso ou não.
PASTA_TEMPORARIA="$(mktemp -d)"
trap 'rm -rf "$PASTA_TEMPORARIA"' EXIT

# Baixa o rclone oficial para ~/.local/bin, conferindo o SHA-256.
instalar_rclone() {
  local temporaria="$PASTA_TEMPORARIA" versao esperado obtido
  versao="$(curl -fsSL https://downloads.rclone.org/version.txt | awk '{print $2}')"
  curl -fsSL -o "$temporaria/rclone.zip" "https://downloads.rclone.org/$versao/rclone-$versao-linux-amd64.zip"
  curl -fsSL -o "$temporaria/SHA256SUMS" "https://downloads.rclone.org/$versao/SHA256SUMS"
  esperado="$(grep " rclone-$versao-linux-amd64.zip\$" "$temporaria/SHA256SUMS" | awk '{print $1}')"
  obtido="$(sha256sum "$temporaria/rclone.zip" | awk '{print $1}')"
  [[ -n "$esperado" && "$esperado" == "$obtido" ]] || falhar "checksum do rclone não confere"
  unzip -q "$temporaria/rclone.zip" -d "$temporaria"
  mkdir -p "$PASTA_BIN"
  install -m 0755 "$temporaria/rclone-$versao-linux-amd64/rclone" "$PASTA_BIN/rclone"
  echo "Instalado: $("$PASTA_BIN/rclone" version | head -n 1)"
}

passo "Conferindo o que é preciso"
BUN="$(command -v bun || true)"
[[ -n "$BUN" ]] || falhar "Bun não encontrado (https://bun.sh)."
for programa in curl unzip flock sha256sum systemctl; do
  command -v "$programa" >/dev/null || falhar "falta o programa $programa."
done
command -v google-chrome >/dev/null ||
  echo "Aviso: google-chrome não encontrado. Defina NOTAS_NAVEGADOR em $ARQUIVO_AMBIENTE."
echo "Bun: $BUN"
# Os caminhos vão entre aspas nas unidades do systemd e no atalho do menu, e
# estes caracteres teriam de ser escapados de um jeito diferente em cada um.
for caminho in "$PROJETO" "$BUN"; do
  if [[ "$caminho" == *[\"\`\$\\%]* || "$caminho" == *$'\n'* ]]; then
    falhar "o caminho \"$caminho\" tem um caractere que o instalador não aceita (\" \` \$ \\ % ou quebra de linha)."
  fi
done

passo "rclone"
RCLONE="$(command -v rclone || true)"
if [[ -z "$RCLONE" ]]; then
  instalar_rclone
  RCLONE="$PASTA_BIN/rclone"
else
  echo "Já instalado: $("$RCLONE" version | head -n 1)"
fi
# Os scripts chamados daqui (trazer-do-drive.sh) usam este rclone, mesmo que
# ~/.local/bin ainda não esteja no PATH.
export RCLONE

passo "Dependências do projeto"
(cd "$PROJETO" && "$BUN" install --frozen-lockfile)

passo "Configuração ($ARQUIVO_AMBIENTE)"
mkdir -p "$PASTA_CONFIG"
if [[ -f "$ARQUIVO_AMBIENTE" ]]; then
  echo "Mantida a configuração existente."
else
  cat >"$ARQUIVO_AMBIENTE" <<EOF
# Configuração do Notas, lida pelos serviços systemd e pelos scripts.
# Depois de mudar: systemctl --user restart notas
NOTAS_DIR=$HOME/Notas
NOTAS_PORTA=4747
NOTAS_REMOTO=gdrive:Notas
NOTAS_MAX_APAGAR=50
RCLONE=$RCLONE
EOF
  echo "Criada com os valores padrão."
fi
# shellcheck source=ambiente.sh
source "$PROJETO/scripts/ambiente.sh"

passo "Pasta das notas ($NOTAS_DIR)"
if [[ ! -f "$NOTAS_DIR/.notas" ]]; then
  # A marca diz à sincronização que esta é a pasta verdadeira (ver
  # sincronizar.sh). Antes de pô-la numa pasta nova ou recriada, traz o que já
  # estiver no Drive: a cópia é de um sentido só e apagaria de lá o que não
  # estivesse aqui.
  "$PROJETO/scripts/trazer-do-drive.sh" ||
    falhar "não consegui ler as notas que já estão no Drive. A pasta não foi marcada, para a cópia não apagá-las de lá; rode de novo com internet."
  mkdir -p "$NOTAS_DIR"
  printf 'Pasta do Notas. Não apague este arquivo: sem ele a cópia para o Drive não roda.\n' >"$NOTAS_DIR/.notas"
fi
if [[ -z "$(find "$NOTAS_DIR" -mindepth 1 -maxdepth 1 -type d ! -name '.*' -print -quit)" ]]; then
  mkdir -p "$NOTAS_DIR/Primeiros passos"
  cp "$PROJETO/scripts/bem-vindo.md" "$NOTAS_DIR/Primeiros passos/Bem-vindo ao Notas.md"
  echo "Criado o caderno de exemplo \"Primeiros passos\"."
fi

passo "Serviços do systemd ($PASTA_UNIDADES)"
mkdir -p "$PASTA_UNIDADES"
for unidade in notas.service notas-sync.service notas-sync.timer; do
  modelo="$(<"$PROJETO/systemd/$unidade")"
  # Substituição com o valor entre aspas: assim um & no caminho é só um &.
  modelo="${modelo//@PROJETO@/"$PROJETO"}"
  printf '%s\n' "${modelo//@BUN@/"$BUN"}" >"$PASTA_UNIDADES/$unidade"
done
systemctl --user daemon-reload
systemctl --user enable --now notas-sync.timer
systemctl --user enable notas.service
systemctl --user restart notas.service

passo "Atalho no menu de aplicativos"
mkdir -p "$PASTA_DADOS/applications" "$PASTA_DADOS/notas"
install -m 0644 "$PROJETO/web/icone.svg" "$PASTA_DADOS/notas/icone.svg"
cat >"$PASTA_DADOS/applications/notas.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Notas
GenericName=Caderno de notas
Comment=Cadernos e notas em Markdown, copiados para o Google Drive
Exec="$PROJETO/scripts/abrir.sh"
Icon=$PASTA_DADOS/notas/icone.svg
Terminal=false
Categories=Utility;TextEditor;
Keywords=notas;markdown;caderno;evernote;
StartupWMClass=Notas
StartupNotify=true
EOF
command -v update-desktop-database >/dev/null && update-desktop-database "$PASTA_DADOS/applications" 2>/dev/null || true

passo "Conferindo o servidor"
endereco="http://127.0.0.1:${NOTAS_PORTA:-4747}/"
for tentativa in $(seq 1 50); do
  curl -fsS -o /dev/null "$endereco" 2>/dev/null && break
  sleep 0.2
done
if curl -fsS -o /dev/null "$endereco"; then
  echo "Servidor respondendo em $endereco"
else
  falhar "o servidor não respondeu. Veja: journalctl --user -u notas -n 50"
fi

passo "Pronto"
echo "Abra pelo menu de aplicativos (\"Notas\") ou rode: $PROJETO/scripts/abrir.sh"
nome_remoto="${NOTAS_REMOTO%%:*}"
if ! "$RCLONE" listremotes 2>/dev/null | grep -qxF "$nome_remoto:"; then
  echo
  echo "Falta conectar o Google Drive (uma vez só): $PROJETO/scripts/conectar-drive.sh"
fi
