// Decide quando copiar a pasta para o Drive. Junta várias mudanças seguidas
// numa cópia só (espera a digitação parar) e nunca roda duas cópias ao mesmo
// tempo: um pedido que chega durante uma cópia vira uma nova cópia logo depois,
// para que a última mudança sempre chegue ao Drive.

import { TEMPORIZADOR_REAL, type Temporizador } from "../temporizador.ts";

export type Agendador = {
  /** Algo mudou na pasta: copia `esperaMs` depois da última mudança. */
  avisarMudanca(): void;
  /**
   * Copia agora. Se já houver uma cópia rodando, agenda uma nova para quando
   * ela terminar. Resolve quando termina a cópia que inclui este pedido.
   */
  sincronizarAgora(): Promise<void>;
  estaRodando(): boolean;
  /** Cancela a espera pendente, para desligar o servidor. true se havia uma. */
  parar(): boolean;
};

export type OpcoesAgendador = {
  executar: () => Promise<void>;
  esperaMs: number;
  aoFalhar: (erro: unknown) => void;
  temporizador?: Temporizador;
};

export function criarAgendador(opcoes: OpcoesAgendador): Agendador {
  const temporizador = opcoes.temporizador ?? TEMPORIZADOR_REAL;
  let esperaPendente: unknown = null;
  let rodadaAtual: Promise<void> | null = null;
  let proximaRodada: Promise<void> | null = null;

  function cancelarEspera(): boolean {
    if (esperaPendente === null) {
      return false;
    }
    temporizador.cancelar(esperaPendente);
    esperaPendente = null;
    return true;
  }

  function iniciarRodada(): Promise<void> {
    const rodada = opcoes
      .executar()
      .catch(opcoes.aoFalhar)
      .finally(() => {
        if (rodadaAtual === rodada) {
          rodadaAtual = null;
        }
      });
    rodadaAtual = rodada;
    return rodada;
  }

  function sincronizarAgora(): Promise<void> {
    cancelarEspera();
    if (rodadaAtual === null) {
      return iniciarRodada();
    }
    proximaRodada ??= rodadaAtual.then(() => {
      proximaRodada = null;
      return iniciarRodada();
    });
    return proximaRodada;
  }

  function avisarMudanca(): void {
    cancelarEspera();
    esperaPendente = temporizador.agendar(() => {
      esperaPendente = null;
      void sincronizarAgora();
    }, opcoes.esperaMs);
  }

  return {
    avisarMudanca,
    sincronizarAgora,
    estaRodando: () => rodadaAtual !== null,
    parar: cancelarEspera,
  };
}
