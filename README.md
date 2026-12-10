# Notas

Cadernos e notas em Markdown, no espírito do Evernote, mas só com o essencial.
Cada nota é um arquivo `.md` comum em `~/Notas/<caderno>/<título>.md`, e a pasta
é copiada sozinha para o Google Drive (`Meu Drive/Notas`).

![três colunas: cadernos, notas e editor com pré-visualização](docs/tela.png)

## Instalar

```bash
scripts/instalar.sh        # rclone, dependências, ~/Notas, serviços e atalho no menu
scripts/conectar-drive.sh  # uma vez só: login no Google pelo navegador e primeira cópia
```

Depois, abra **Notas** pelo menu de aplicativos (ou `scripts/abrir.sh`).

O instalador pode rodar de novo a qualquer momento, por exemplo depois de mudar o
código: ele mantém a configuração e as notas e reinicia o serviço.

Num computador novo, ou se a pasta `~/Notas` sumiu, é o mesmo caminho: as notas que já
estão no Drive descem para `~/Notas` antes da primeira cópia (sem sobrescrever nada que
já esteja aqui). Para trazê-las à mão: `scripts/trazer-do-drive.sh`.
`scripts/desinstalar.sh` tira os serviços e o atalho sem tocar nas notas.

## Uso

- **Cadernos** à esquerda (o `+` cria; passe o mouse sobre um para renomear ou excluir).
- **Notas** no meio, da mais recente para a mais antiga. O `+` cria uma nota "Sem título"
  com o título em foco: digite o nome e tecle Enter.
- **Editor** à direita: Markdown com realce, e pré-visualização em *Editar*, *Dividido* ou
  *Visualizar*. Salva sozinho enquanto você escreve; `Ctrl+S` salva na hora.
- **Barra inferior**: situação da cópia para o Drive e o botão *Sincronizar agora*.

Excluir nunca apaga de vez: a nota (ou o caderno inteiro) vai para
`~/Notas/.lixeira/<data-hora>/`, com os nomes originais. No Drive, o que some fica
30 dias na lixeira de lá.

Se uma nota aberta for alterada por outro programa, o Notas não sobrescreve sem
perguntar: oferece *Manter a minha* ou *Usar a do disco*.

Se uma gravação falhar, o texto continua na tela. *Não salvou — tentando de novo*: o
servidor não respondeu, e ele tenta a cada 5 s. *Não salvou: (motivo)*: o servidor
recusou; resolva o motivo e digite ou tecle `Ctrl+S` para tentar de novo.

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Notas | `~/Notas/<caderno>/<título>.md` |
| Lixeira | `~/Notas/.lixeira/` (oculta, não vai para o Drive) |
| Configuração | `~/.config/notas/notas.env` |
| Situação e log da última cópia | `~/.local/state/notas/` |
| Serviços | `~/.config/systemd/user/notas.service`, `notas-sync.service`, `notas-sync.timer` |
| Atalho | `~/.local/share/applications/notas.desktop` |

## Como a cópia para o Drive funciona

- O servidor pede uma cópia 10 s depois da última mudança; um timer do systemd copia
  também a cada 15 min, o que cobre falta de internet e mudanças com o programa fechado.
- `scripts/sincronizar.sh` roda `rclone sync ~/Notas gdrive:Notas`, **num sentido só**: o
  computador manda. Editar os arquivos direto no Drive não volta para cá (e é desfeito na
  cópia seguinte).
- O rclone tem permissão `drive.file`: vê e altera só os arquivos que ele mesmo criou
  (a pasta `Notas`), nada do resto do seu Drive. Se já existir uma pasta `Notas` criada
  por você no Drive, ele não a enxerga e cria outra com o mesmo nome.
- Travas contra perder o Drive: sem o arquivo `~/Notas/.notas` a cópia não roda (a pasta
  pode ter sumido). E antes de cada cópia o script simula e conta quantos arquivos sairiam
  do Drive: acima de 50, a cópia não acontece, nem em parte, até você confirmar. Se você
  excluiu um caderno grande de propósito, rode o comando que a própria mensagem mostra
  (`NOTAS_MAX_APAGAR=<quantidade> scripts/sincronizar.sh`).

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Barra: "Google Drive não conectado" | `scripts/conectar-drive.sh` |
| Barra: "acesso … expirou ou foi revogado" | `scripts/conectar-drive.sh --reconectar` |
| Barra: "Servidor do Notas fora do ar" | `systemctl --user restart notas` e `journalctl --user -u notas -n 50` |
| Barra: "A cópia apagaria N arquivos no Drive…" | Se foi de propósito, `NOTAS_MAX_APAGAR=N scripts/sincronizar.sh` (o comando vem na mensagem). Se não, veja o que sumiu de `~/Notas` (a lixeira está em `~/Notas/.lixeira`) |
| Editor: "Não salvou: …" | O servidor recusou a gravação pelo motivo mostrado; o texto continua na tela |
| Ver o que o rclone disse | `cat ~/.local/state/notas/sincronizacao.log` |

## Desenvolvimento

```bash
bun install
bun test              # unidade e integração (inclui o sincronizar.sh com o rclone de verdade)
bun run test:e2e      # ponta a ponta no Google Chrome sem janela
bun run typecheck
NOTAS_DIR=/tmp/notas-dev NOTAS_PORTA=4748 bun start   # servidor de teste (crie a pasta e o arquivo .notas antes)
```

O servidor (`src/`) é Bun puro, sem framework; a página (`web/`) é TypeScript sem
framework, compilada em memória com `Bun.build` quando o servidor sobe. O design e as
decisões estão em [`docs/design.md`](docs/design.md).
