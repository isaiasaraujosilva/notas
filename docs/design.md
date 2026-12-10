# Notas — design

Data: 10/12/2026. Uso pessoal, um usuário, um computador (elementary OS 8).

## Intenção

Um caderno de notas no espírito do Evernote, reduzido ao essencial: **cadernos**
e **notas**, escritas em **Markdown** e guardadas como arquivos `.md` comuns
numa pasta que vai para o **Google Drive**. Os arquivos são a fonte da verdade:
abrem em qualquer editor, sobrevivem ao programa e ficam legíveis no Drive.

## Objetivos

- Criar, renomear e excluir cadernos (pastas).
- Criar, editar, renomear e excluir notas (arquivos `.md` dentro do caderno).
- Editor de Markdown com realce de sintaxe e pré-visualização (editar,
  dividido, visualizar).
- Salvamento automático, sem botão "salvar" obrigatório.
- Cópia automática da pasta para o Google Drive, também sem ação manual.
- Abrir pelo menu de aplicativos, numa janela própria.

## Fora do escopo (não-objetivos)

Etiquetas, anexos e imagens coladas, busca, mover nota entre cadernos,
cadernos aninhados, compartilhamento, vários usuários, celular, criptografia,
edição das notas fora deste computador (a cópia para o Drive é de um sentido só).
Mover nota entre cadernos e busca por título são fáceis de acrescentar depois.

## Anti-objetivos (falha mesmo que "funcione")

- **Perder uma nota.** Toda escrita é atômica; excluir manda para a lixeira; a
  sincronização tem travas contra apagar o Drive inteiro.
- **Prender as notas num formato próprio.** Nada de banco de dados: só pastas e
  `.md`.
- **Deixar outro site ler ou alterar as notas** pelo servidor local.

## Abordagens consideradas

| | Como | Por que não / por que sim |
|---|---|---|
| **A (escolhida)** | Pasta local `~/Notas` + `rclone sync` para `Meu Drive/Notas` | Rápido, funciona sem internet, nomes reais no Drive. Custa instalar o rclone e um login único. |
| B | Gravar direto na montagem do Drive do GNOME (gvfs) | A montagem expõe IDs no lugar dos nomes, é lenta, não funciona sem internet e renomear pode duplicar arquivos. |
| C | O programa fala com a API do Drive | Exige projeto e credenciais no Google Cloud e muito mais código; sem ganho para um usuário só. |

Forma do programa: servidor local em **Bun** + página aberta como **janela
própria do Chrome** (`--app`). Alternativas descartadas: app nativo GTK
(pré-visualização de Markdown dá muito mais trabalho) e Electron (~200 MB para
o mesmo resultado).

## Decisões

### Pasta e nomes

- Raiz: `~/Notas` (variável `NOTAS_DIR`). Caderno = subpasta direta. Nota =
  arquivo `<título>.md` dentro do caderno. **O título é o nome do arquivo**; o
  conteúdo do arquivo é só o corpo da nota.
- O instalador cria a raiz com um arquivo-marca `.notas`. O servidor **não**
  recria a raiz se ela sumir, e a sincronização se recusa a rodar sem a marca:
  uma pasta vazia por acidente nunca vira "apague tudo no Drive".
- Antes de pôr a marca numa pasta nova (computador novo, pasta recriada), o
  instalador traz do Drive o que já estiver lá (`scripts/trazer-do-drive.sh`,
  `rclone copy --ignore-existing`, nunca sobrescreve nem apaga nada local); se
  o Drive está conectado e não pôde ser lido, a pasta não é marcada.
  `scripts/conectar-drive.sh` faz o mesmo antes da primeira cópia.
- Nome válido: aparado, normalizado em NFC, 1 a 100 caracteres, no máximo 200
  bytes em UTF-8, sem `/ \ : * ? " < > |` nem caracteres de controle, sem
  começar por `.` (ponto inicial = oculto, reservado ao programa).
- A listagem ignora o que começa com `.`, arquivos soltos na raiz, subpastas
  dentro de caderno e arquivos que não terminam em `.md`.
- Cadernos em ordem alfabética (pt-BR, numérica); notas da mais recente para a
  mais antiga.

### Escrita segura

- Salvar grava num arquivo temporário oculto na mesma pasta
  (`.gravando-<aleatório>.tmp`, nome curto: cabe mesmo ao lado de uma nota com
  nome perto do limite de 255 bytes) e renomeia por cima (atômico no ext4).
- Cada nota tem uma **versão** = hash do conteúdo em disco. Salvar exige a
  versão que o cliente leu; se o arquivo mudou por fora, o servidor responde
  409 e a tela oferece "recarregar do disco" ou "manter a minha".
- Toda alteração no disco (criar, salvar, renomear, excluir) passa por uma fila
  única no servidor: "comparar a versão e gravar" e "achar o primeiro nome livre
  e criar" nunca se intercalam (duas janelas abertas, clique duplo no `+`).
- Renomear recusa nome já existente.
- Excluir move para `~/Notas/.lixeira/<data-hora>/<caderno>/<nota>.md` (ou a
  pasta inteira do caderno). A lixeira é oculta e não vai para o Drive.

### Servidor local

- `Bun.serve` em `127.0.0.1:4747` (variável `NOTAS_PORTA`), serviço systemd do
  usuário, sempre ligado (`notas.service`).
- A página é compilada em memória com `Bun.build` na partida do servidor.
- Proteções contra outros sites: só atende `Host` igual a `127.0.0.1:<porta>`
  ou `localhost:<porta>` (contra DNS rebinding); a API exige o cabeçalho
  `X-Notas: 1` (força preflight de CORS, que nunca é aceito) e, se houver
  `Origin`, ele tem de ser o próprio servidor; CSP restritiva na página.
- A pré-visualização passa o HTML gerado pelo `marked` no DOMPurify, que
  também tira `<style>` e `style=` (a página aceita CSS inline, e uma nota
  poderia esconder o app). Antes de confiar no DOMPurify, a página confere que
  ele limpa uma amostra perigosa; se não limpar, mostra o Markdown como texto.

### Sincronização com o Drive

- Remoto do rclone `gdrive`, tipo `drive`, com escopo **`drive.file`**: o rclone
  só enxerga os arquivos que ele mesmo criou, não o resto do Drive.
- `scripts/sincronizar.sh` roda `rclone sync ~/Notas gdrive:Notas`, de um
  sentido só, com `--track-renames` (renomear vira mover no Drive, preservando o
  histórico), excluindo ocultos, e lixeira do Drive ligada (o que some no Drive
  fica 30 dias na lixeira de lá).
- Trava de exclusões: antes da cópia, uma simulação (`--dry-run`) conta quantos
  arquivos sairiam do Drive. Acima de `NOTAS_MAX_APAGAR` (50), nada é copiado nem
  apagado, em nenhuma rodada, até alguém rodar o script com o limite aumentado
  (saída 5, com o comando pronto na mensagem). O `--max-delete` sozinho não
  serve: ele apaga até o limite e só então para, e a rodada seguinte apaga mais
  um lote. Ele fica como segunda trava, para mudanças entre a simulação e a
  cópia.
- Trava por `flock`, para o timer e o servidor nunca rodarem juntos.
- Gatilhos: o servidor agenda uma sincronização 10 s depois da última mudança
  (com reexecução se outra mudança chegar durante a cópia) e um timer systemd
  roda a cada 15 min (`notas-sync.timer`), cobrindo falta de internet e mudanças
  feitas com o programa fechado. Ao desligar (logout), uma cópia que ainda
  esperava os 10 s roda na hora, com prazo de 30 s.
- O script grava o resultado em `~/.local/state/notas/sincronizacao.json`; a
  tela mostra "Drive: sincronizado às HH:MM", "sem conexão/erro" ou "não
  configurado", com botão "Sincronizar agora".

### Tela

Três colunas, como o Evernote:

```
┌─────────────┬──────────────────┬───────────────────────────────────────┐
│ CADERNOS  + │ NOTAS          + │ Título da nota                        │
│ ▸ Trabalho 4│ Reunião de terça │ [Editar|Dividido|Visualizar]   Salvo  │
│   Pessoal  2│ hoje 14:32       │ ┌──────────────────┬────────────────┐ │
│   Estudos  7│ - pauta: orçam…  │ │ # Pauta          │ Pauta          │ │
│             │ Ideias           │ │ - orçamento      │ • orçamento    │ │
│             │ ontem            │ └──────────────────┴────────────────┘ │
├─────────────┴──────────────────┴───────────────────────────────────────┤
│ Drive: sincronizado às 14:32                       [Sincronizar agora] │
└────────────────────────────────────────────────────────────────────────┘
```

- Editor CodeMirror 6 com realce de Markdown e quebra de linha; Ctrl+S salva na
  hora. Autosave 800 ms depois de parar de digitar e ao sair da nota/janela.
- Toda gravação vai num pedido `keepalive` quando cabe (até ~60 KiB): fechar a
  janela logo depois de digitar não perde a última frase. Ao fechar, a gravação
  sai pelo mesmo caminho das outras (com a versão), e o navegador só pede
  confirmação se algo pode se perder (nota grande, servidor que acabou de
  falhar, conflito sem resposta, texto digitado durante uma gravação).
- Falha de gravação nunca perde o texto. Servidor fora do ar: tenta de novo a
  cada 5 s. Servidor recusou (caderno sumiu, nota grande demais): para e mostra
  o motivo; a próxima digitação ou Ctrl+S tenta de novo.
- Cada nota aberta tem o próprio contexto de gravação: resposta atrasada de uma
  nota já fechada (gravação, renomear, pergunta de conflito) não mexe na nota
  aberta agora. A pergunta de conflito abre com o foco no título, não num botão:
  quem ainda está digitando não escolhe sem querer.
- As listas reaproveitam os itens que não mudaram: atualizar a lista (ao voltar
  à janela, depois de salvar) não engole um clique que já começou.
- Diálogos com `<dialog>` nativo. Tema claro/escuro conforme o sistema.

### Instalação

`scripts/instalar.sh` (idempotente): dependências do Bun, `~/Notas` com a marca
(trazendo antes o que já estiver no Drive), unidades systemd do usuário
(servidor e timer), atalho `.desktop` com ícone. Recusa caminho de projeto com
aspas, crase, cifrão, barra invertida ou `%`, que precisariam de escapes
diferentes no systemd e no `.desktop`.
`scripts/conectar-drive.sh`: login único no Google (abre o navegador), traz do
Drive o que já estiver lá e faz a primeira sincronização. `scripts/desinstalar.sh` remove serviços e atalho, sem
tocar nas notas.

## Deixado para quem constrói

Organização interna dos módulos, estilos visuais, mensagens de erro exatas,
intervalo de atualização do status na tela.
