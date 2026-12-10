import { describe, expect, test } from "bun:test";
import type { Temporizador } from "../temporizador.ts";
import { criarAgendador } from "./agendador.ts";

/** Relógio de mentira: as esperas só disparam quando o teste manda. */
function temporizadorManual() {
  const esperas = new Map<number, { acao: () => void; esperaMs: number }>();
  let proximoIdentificador = 1;
  const temporizador: Temporizador = {
    agendar(acao, esperaMs) {
      const identificador = proximoIdentificador++;
      esperas.set(identificador, { acao, esperaMs });
      return identificador;
    },
    cancelar(identificador) {
      esperas.delete(identificador as number);
    },
  };
  return {
    temporizador,
    pendentes: () => [...esperas.values()].map((espera) => espera.esperaMs),
    dispararTodas() {
      const agora = [...esperas.values()];
      esperas.clear();
      for (const espera of agora) {
        espera.acao();
      }
    },
  };
}

/** Uma cópia para o Drive que só termina quando o teste libera. */
function copiaControlada() {
  const liberacoes: Array<() => void> = [];
  let inicios = 0;
  return {
    executar: () =>
      new Promise<void>((liberar) => {
        inicios++;
        liberacoes.push(liberar);
      }),
    inicios: () => inicios,
    liberarAtual: () => liberacoes.shift()?.(),
  };
}

/** Deixa as promessas encadeadas andarem. */
const andarFila = () => new Promise((resolver) => setTimeout(resolver, 0));

// ---------------------------------------------------------------------------
// Digitar gera uma mudança a cada salvamento automático; o Drive só precisa da
// última. Cada aviso reinicia a espera, e só quando ela vence a cópia roda.
// ---------------------------------------------------------------------------

describe("avisarMudanca", () => {
  test("várias mudanças seguidas viram uma cópia só, depois da espera", async () => {
    const relogio = temporizadorManual();
    const copia = copiaControlada();
    const agendador = criarAgendador({
      executar: copia.executar,
      esperaMs: 10_000,
      aoFalhar: () => {},
      temporizador: relogio.temporizador,
    });

    agendador.avisarMudanca();
    agendador.avisarMudanca();
    agendador.avisarMudanca();

    expect(relogio.pendentes()).toEqual([10_000]);
    expect(copia.inicios()).toBe(0);

    relogio.dispararTodas();
    expect(copia.inicios()).toBe(1);
    expect(agendador.estaRodando()).toBe(true);

    copia.liberarAtual();
    await andarFila();
    expect(agendador.estaRodando()).toBe(false);
  });

  test("parar cancela a espera pendente", () => {
    const relogio = temporizadorManual();
    const copia = copiaControlada();
    const agendador = criarAgendador({
      executar: copia.executar,
      esperaMs: 10_000,
      aoFalhar: () => {},
      temporizador: relogio.temporizador,
    });

    expect(agendador.parar()).toBe(false);
    agendador.avisarMudanca();
    expect(agendador.parar()).toBe(true);

    expect(relogio.pendentes()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Duas cópias nunca rodam juntas. Um pedido durante uma cópia não se perde:
// vira uma única cópia extra logo depois, porque a mudança que o motivou pode
// ter chegado depois que a cópia em andamento já leu aquele arquivo.
// ---------------------------------------------------------------------------

describe("sincronizarAgora", () => {
  test("pedidos durante uma cópia viram uma única cópia extra depois dela", async () => {
    const copia = copiaControlada();
    const agendador = criarAgendador({ executar: copia.executar, esperaMs: 10_000, aoFalhar: () => {} });

    const primeira = agendador.sincronizarAgora();
    const segunda = agendador.sincronizarAgora();
    const terceira = agendador.sincronizarAgora();
    expect(segunda).toBe(terceira);
    expect(copia.inicios()).toBe(1);

    copia.liberarAtual();
    await primeira;
    await andarFila();
    expect(copia.inicios()).toBe(2);

    copia.liberarAtual();
    await segunda;
    expect(agendador.estaRodando()).toBe(false);
  });

  test("cancela a espera de uma mudança, que já vai junto", () => {
    const relogio = temporizadorManual();
    const copia = copiaControlada();
    const agendador = criarAgendador({
      executar: copia.executar,
      esperaMs: 10_000,
      aoFalhar: () => {},
      temporizador: relogio.temporizador,
    });

    agendador.avisarMudanca();
    void agendador.sincronizarAgora();

    expect(relogio.pendentes()).toEqual([]);
    expect(copia.inicios()).toBe(1);
  });

  test("falha na cópia é avisada e não trava as próximas", async () => {
    const falhas: unknown[] = [];
    let tentativas = 0;
    const agendador = criarAgendador({
      executar: async () => {
        tentativas++;
        if (tentativas === 1) {
          throw new Error("sem internet");
        }
      },
      esperaMs: 10_000,
      aoFalhar: (erro) => falhas.push(erro),
    });

    await agendador.sincronizarAgora();
    await agendador.sincronizarAgora();

    expect(falhas).toHaveLength(1);
    expect(tentativas).toBe(2);
    expect(agendador.estaRodando()).toBe(false);
  });
});
