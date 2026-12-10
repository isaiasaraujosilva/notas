// A nota aberta no editor e o salvamento automático dela. Toda troca de nota
// passa por fechar(), que grava o que estiver pendente antes; se não der para
// gravar, pergunta antes de deixar o texto para trás.
//
// Cada abertura tem o próprio contexto (alvo e salvamento). Gravações,
// situações e respostas de diálogo de uma nota que já foi fechada não mexem
// na nota aberta agora.

import { resumirMarkdown } from "../src/resumo.ts";
import type { Nota, NotaResumo } from "../src/tipos.ts";
import * as api from "./api.ts";
import type { Dialogos } from "./dialogos.ts";
import type { EstadoDaTela } from "./estado.ts";
import type { Loja } from "./loja.ts";
import { type Salvamento, type SituacaoSalvamento, criarSalvamento } from "./salvamento.ts";

const ESPERA_SALVAMENTO_MS = 800;
const ESPERA_NOVA_TENTATIVA_MS = 5000;

export type AlvoDaEdicao = { caderno: string; titulo: string };

export type SessaoDeEdicao = {
  abrir(nota: Nota, opcoes?: { focarTitulo?: boolean }): void;
  alterado(conteudo: string): void;
  /** Grava o pendente; true se nada ficou para trás. */
  descarregar(): Promise<boolean>;
  /** Grava e fecha; false se o usuário preferiu ficar na nota. */
  fechar(): Promise<boolean>;
  /** Fecha sem gravar (a nota acabou de ir para a lixeira). */
  descartar(): void;
  /**
   * A nota (ou o caderno dela) mudou de nome: as próximas gravações vão para o
   * nome novo. Só vale se a nota aberta ainda for `antigo`: a resposta de um
   * renomear pode chegar depois de outra nota ter sido aberta.
   */
  alvoRenomeado(antigo: AlvoDaEdicao, novo: AlvoDaEdicao): void;
  /** Pergunta de novo o que fazer com um conflito pendente. */
  resolverConflito(): Promise<void>;
  /** Janela fechando: dispara a gravação sem esperar. true se algo pode se perder. */
  salvarAoSair(): boolean;
  aberta(): AlvoDaEdicao | null;
};

type Contexto = {
  alvo: AlvoDaEdicao;
  salvamento: Salvamento;
  /** Pergunta de conflito aberta agora; null se nenhuma. Evita abrir duas. */
  perguntaDeConflito: Promise<void> | null;
};

/** Lista de notas com o item da nota recém-gravada atualizado e reordenado. */
function listaComNotaGravada(notas: NotaResumo[], titulo: string, conteudo: string, modificadaEm: string): NotaResumo[] {
  const atualizada: NotaResumo = { titulo, modificadaEm, resumo: resumirMarkdown(conteudo) };
  return [atualizada, ...notas.filter((nota) => nota.titulo !== titulo)].sort((primeira, segunda) =>
    segunda.modificadaEm.localeCompare(primeira.modificadaEm),
  );
}

function mesmoAlvo(primeiro: AlvoDaEdicao, segundo: AlvoDaEdicao): boolean {
  return primeiro.caderno === segundo.caderno && primeiro.titulo === segundo.titulo;
}

/** Por que o texto não foi gravado, para a pergunta de sair sem salvar. */
function motivoDeNaoTerGravado(estado: EstadoDaTela): string {
  switch (estado.salvamento) {
    case "conflito":
      return "a nota foi alterada fora do Notas e o conflito não foi resolvido";
    case "recusado":
      return `o servidor recusou: ${estado.erroDoSalvamento ?? "sem motivo informado"}`;
    default:
      return "o servidor do Notas não respondeu";
  }
}

export function criarSessaoDeEdicao(loja: Loja<EstadoDaTela>, dialogos: Dialogos): SessaoDeEdicao {
  let atual: Contexto | null = null;
  let contadorDeAberturas = 0;

  async function gravarNoAlvo(contexto: Contexto, conteudo: string, versao: string): Promise<string> {
    const destino = contexto.alvo;
    const salva = await api.salvarNota(destino.caderno, destino.titulo, conteudo, versao);
    if (loja.obter().cadernoSelecionado === destino.caderno) {
      loja.atualizar({ notas: listaComNotaGravada(loja.obter().notas, destino.titulo, conteudo, salva.modificadaEm) });
    }
    return salva.versao;
  }

  function mudarSituacao(contexto: Contexto, situacao: SituacaoSalvamento, erro: unknown): void {
    if (atual !== contexto) {
      return;
    }
    loja.atualizar({ salvamento: situacao, erroDoSalvamento: erro === undefined ? null : api.mensagemDoErro(erro) });
    if (situacao === "conflito") {
      void perguntarSobreConflito(contexto);
    }
  }

  async function responderConflito(contexto: Contexto): Promise<void> {
    const escolha = await dialogos.escolher(
      "A nota mudou fora do Notas",
      `"${contexto.alvo.titulo}" foi alterada por outro programa ou outra janela enquanto você editava. Qual versão fica?`,
      [
        { valor: "disco", texto: "Usar a do disco", perigoso: true },
        { valor: "minha", texto: "Manter a minha", principal: true },
      ],
    );
    if (atual !== contexto || escolha === null) {
      return;
    }
    try {
      if (escolha === "minha") {
        await contexto.salvamento.sobrescrever();
        return;
      }
      const doDisco = await api.lerNota(contexto.alvo.caderno, contexto.alvo.titulo);
      if (atual === contexto) {
        abrir(doDisco);
      }
    } catch (erro) {
      await dialogos.avisar("Não foi possível resolver o conflito", api.mensagemDoErro(erro));
    }
  }

  /** Abre a pergunta do conflito, ou devolve a que já está aberta. */
  function perguntarSobreConflito(contexto: Contexto): Promise<void> {
    contexto.perguntaDeConflito ??= responderConflito(contexto).finally(() => {
      contexto.perguntaDeConflito = null;
    });
    return contexto.perguntaDeConflito;
  }

  function abrir(nota: Nota, opcoes: { focarTitulo?: boolean } = {}): void {
    atual?.salvamento.parar();
    const contexto: Contexto = {
      alvo: { caderno: nota.caderno, titulo: nota.titulo },
      perguntaDeConflito: null,
      salvamento: criarSalvamento({
        versaoInicial: nota.versao,
        gravar: (conteudo, versao) => gravarNoAlvo(contexto, conteudo, versao),
        versaoDoConflito: api.versaoDoConflito,
        falhaPassageira: api.falhaPassageira,
        sobreviveAoFechamento: api.gravacaoSobreviveAoFechamento,
        aoMudarSituacao: (situacao, erro) => mudarSituacao(contexto, situacao, erro),
        esperaMs: ESPERA_SALVAMENTO_MS,
        esperaNovaTentativaMs: ESPERA_NOVA_TENTATIVA_MS,
      }),
    };
    atual = contexto;
    contadorDeAberturas++;
    loja.atualizar({
      notaAberta: {
        ...contexto.alvo,
        conteudo: nota.conteudo,
        abertura: contadorDeAberturas,
        focarTitulo: opcoes.focarTitulo ?? false,
      },
      salvamento: "salvo",
      erroDoSalvamento: null,
    });
  }

  function descartar(): void {
    atual?.salvamento.parar();
    atual = null;
    loja.atualizar({ notaAberta: null, salvamento: "salvo", erroDoSalvamento: null });
  }

  async function descarregar(): Promise<boolean> {
    const contexto = atual;
    if (contexto === null) {
      return true;
    }
    await contexto.salvamento.descarregar();
    return contexto.salvamento.conteudoPendente() === null;
  }

  async function fechar(): Promise<boolean> {
    const contexto = atual;
    if (contexto === null) {
      return true;
    }
    await contexto.salvamento.descarregar();
    // A gravação de agora pode ter dado conflito e aberto a pergunta: ela é
    // respondida antes, em vez de outro diálogo abrir por cima.
    if (contexto.perguntaDeConflito !== null) {
      await contexto.perguntaDeConflito;
      return fechar();
    }
    if (contexto.salvamento.conteudoPendente() === null) {
      descartar();
      return true;
    }
    const sair = await dialogos.confirmar({
      titulo: "Alterações não salvas",
      mensagem: `As últimas alterações desta nota não foram gravadas (${motivoDeNaoTerGravado(loja.obter())}). Sair da nota e perdê-las?`,
      textoBotao: "Sair sem salvar",
      perigoso: true,
    });
    if (sair && atual === contexto) {
      descartar();
    }
    return sair;
  }

  return {
    abrir,
    alterado: (conteudo) => atual?.salvamento.alterado(conteudo),
    descarregar,
    fechar,
    descartar,
    alvoRenomeado(antigo, novo) {
      const notaAberta = loja.obter().notaAberta;
      if (atual === null || notaAberta === null || !mesmoAlvo(atual.alvo, antigo)) {
        return;
      }
      atual.alvo = { ...novo };
      loja.atualizar({ notaAberta: { ...notaAberta, ...novo, focarTitulo: false } });
    },
    async resolverConflito() {
      if (atual !== null && loja.obter().salvamento === "conflito") {
        await perguntarSobreConflito(atual);
      }
    },
    salvarAoSair: () => atual?.salvamento.descarregarAoSair() ?? false,
    aberta: () => (atual === null ? null : { ...atual.alvo }),
  };
}
