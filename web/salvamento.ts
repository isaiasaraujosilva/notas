// Salvamento automático de uma nota aberta. Espera a digitação parar, nunca
// manda duas gravações ao mesmo tempo e nunca perde um texto: se a gravação
// falha, o texto continua pendente. Se o servidor não respondeu, tenta de novo
// sozinho; se ele recusou (caderno sumiu, nota grande demais), repetir não
// adianta, e a tela mostra o motivo.

import { TEMPORIZADOR_REAL, type Temporizador } from "../src/temporizador.ts";

export type SituacaoSalvamento = "salvo" | "alterado" | "salvando" | "erro" | "recusado" | "conflito";

export type OpcoesSalvamento = {
  versaoInicial: string;
  /** Grava o conteúdo exigindo a versão; devolve a nova versão. */
  gravar: (conteudo: string, versao: string) => Promise<string>;
  /** Versão em disco se o erro for conflito de versão; senão null. */
  versaoDoConflito: (erro: unknown) => string | null;
  /** true se a falha pode passar sozinha (servidor fora do ar): vale tentar de novo. */
  falhaPassageira: (erro: unknown) => boolean;
  /** true se a gravação deste conteúdo termina mesmo que a janela feche no meio. */
  sobreviveAoFechamento: (conteudo: string) => boolean;
  /** Em "erro" e "recusado", vem junto o erro que causou. */
  aoMudarSituacao: (situacao: SituacaoSalvamento, erro?: unknown) => void;
  esperaMs: number;
  esperaNovaTentativaMs: number;
  temporizador?: Temporizador;
};

export type Salvamento = {
  /** O texto mudou: grava depois que a digitação parar. */
  alterado(conteudo: string): void;
  /** Grava agora o que estiver pendente e espera terminar. */
  descarregar(): Promise<void>;
  /**
   * A janela está fechando: começa a gravar agora o que estiver pendente, sem
   * esperar. Devolve true se algo pode se perder com o fechamento (o navegador
   * deve pedir confirmação). Se a janela não fechar, a gravação segue o fluxo
   * normal: a versão nova é adotada e nada é gravado duas vezes.
   */
  descarregarAoSair(): boolean;
  /** Depois de um conflito: adota a versão do disco e grava o texto da tela por cima. */
  sobrescrever(): Promise<void>;
  /** Texto que ainda não chegou ao disco, ou null. */
  conteudoPendente(): string | null;
  versao(): string;
  parar(): void;
};

export function criarSalvamento(opcoes: OpcoesSalvamento): Salvamento {
  const temporizador = opcoes.temporizador ?? TEMPORIZADOR_REAL;
  let versao = opcoes.versaoInicial;
  let pendente: string | null = null;
  let gravacaoEmAndamento: Promise<boolean> | null = null;
  /** Texto da gravação em andamento; null quando nenhuma está em andamento. */
  let conteudoEmGravacao: string | null = null;
  /** A última gravação falhou: o servidor pode estar fora e o pedido ao sair se perder. */
  let ultimaFalhou = false;
  let espera: unknown = null;
  /** Versão que estava no disco quando o conflito aconteceu; null fora de conflito. */
  let versaoEmConflito: string | null = null;
  let parado = false;

  function cancelarEspera(): void {
    if (espera !== null) {
      temporizador.cancelar(espera);
      espera = null;
    }
  }

  function agendarGravacao(esperaMs: number): void {
    cancelarEspera();
    espera = temporizador.agendar(() => {
      espera = null;
      void descarregar();
    }, esperaMs);
  }

  /** Grava o pendente uma vez. Devolve false se falhou. */
  async function gravarPendente(conteudo: string): Promise<boolean> {
    pendente = null;
    conteudoEmGravacao = conteudo;
    opcoes.aoMudarSituacao("salvando");
    try {
      versao = await opcoes.gravar(conteudo, versao);
      ultimaFalhou = false;
      opcoes.aoMudarSituacao(pendente === null ? "salvo" : "alterado");
      return true;
    } catch (erro) {
      ultimaFalhou = true;
      pendente ??= conteudo;
      const versaoNoDisco = opcoes.versaoDoConflito(erro);
      if (versaoNoDisco !== null) {
        versaoEmConflito = versaoNoDisco;
        opcoes.aoMudarSituacao("conflito");
      } else if (opcoes.falhaPassageira(erro)) {
        opcoes.aoMudarSituacao("erro", erro);
        if (!parado) {
          agendarGravacao(opcoes.esperaNovaTentativaMs);
        }
      } else {
        // Recusado: a próxima digitação (ou Ctrl+S) tenta de novo.
        opcoes.aoMudarSituacao("recusado", erro);
      }
      return false;
    } finally {
      conteudoEmGravacao = null;
    }
  }

  async function descarregar(): Promise<void> {
    cancelarEspera();
    while (versaoEmConflito === null) {
      if (gravacaoEmAndamento !== null) {
        await gravacaoEmAndamento;
        continue;
      }
      if (pendente === null) {
        return;
      }
      gravacaoEmAndamento = gravarPendente(pendente);
      const gravou = await gravacaoEmAndamento;
      gravacaoEmAndamento = null;
      if (!gravou) {
        return;
      }
    }
  }

  return {
    alterado(conteudo) {
      pendente = conteudo;
      if (versaoEmConflito !== null) {
        return;
      }
      opcoes.aoMudarSituacao("alterado");
      agendarGravacao(opcoes.esperaMs);
    },
    descarregar,
    descarregarAoSair() {
      // descarregar() dispara a gravação antes do primeiro await: quando a
      // linha seguinte roda, o pedido já saiu.
      void descarregar();
      const gravacaoQueSePerde = conteudoEmGravacao !== null && !opcoes.sobreviveAoFechamento(conteudoEmGravacao);
      return pendente !== null || ultimaFalhou || gravacaoQueSePerde;
    },
    async sobrescrever() {
      if (versaoEmConflito === null) {
        return;
      }
      versao = versaoEmConflito;
      versaoEmConflito = null;
      await descarregar();
    },
    conteudoPendente: () => pendente,
    versao: () => versao,
    parar() {
      parado = true;
      cancelarEspera();
    },
  };
}
