# Carregado pelos outros scripts (source). Lê ~/.config/notas/notas.env, o
# mesmo arquivo que os serviços systemd usam, sem sobrescrever variáveis que
# já vieram do ambiente: quem chama (um teste, um comando à mão) manda.

carregar_ambiente_das_notas() {
  local arquivo="${NOTAS_ARQUIVO_AMBIENTE:-${XDG_CONFIG_HOME:-$HOME/.config}/notas/notas.env}"
  local linha chave valor
  [[ -f "$arquivo" ]] || return 0
  while IFS= read -r linha || [[ -n "$linha" ]]; do
    [[ "$linha" =~ ^[[:space:]]*(#|$) ]] && continue
    chave="${linha%%=*}"
    valor="${linha#*=}"
    [[ "$chave" =~ ^[A-Z_][A-Z0-9_]*$ ]] || continue
    # Aspas em volta do valor saem, como o systemd faz no EnvironmentFile.
    if [[ "$valor" =~ ^\"(.*)\"$ || "$valor" =~ ^\'(.*)\'$ ]]; then
      valor="${BASH_REMATCH[1]}"
    fi
    if [[ -z "${!chave+definida}" ]]; then
      export "$chave=$valor"
    fi
  done <"$arquivo"
}

carregar_ambiente_das_notas
