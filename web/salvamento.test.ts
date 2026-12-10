import { describe, expect, test } from "bun:test";
import type { Temporizador } from "../src/temporizador.ts";
import { type SituacaoSalvamento, criarSalvamento } from "./salvamento.ts";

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

type Falha = "rede" | "recusa" | "conflito";

/** Disco de mentira: guarda o texto e a versão, e falha quando mandado. */
function discoFalso() {
  let versaoNoDisco = "v0";
  let conteudoNoDisco = "";
  let gravacoes = 0;
  let proximaFalha: Falha | null = null;
  return {
    async gravar(conteudo: string, versao: string): Promise<string> {
      gravacoes++;
      const falha = proximaFalha;
      proximaFalha = null;
      if (falha === "rede") {
        throw new Error("sem servidor");
      }
      if (falha === "recusa") {
        throw { recusa: "A nota passou do tamanho máximo." };
      }
      if (falha === "conflito" || versao !== versaoNoDisco) {
        throw { conflito: versaoNoDisco };
      }
      conteudoNoDisco = conteudo;
      versaoNoDisco = `v${gravacoes}`;
      return versaoNoDisco;
    },
    versaoDoConflito: (erro: unknown) =>
      typeof erro === "object" && erro !== null && "conflito" in erro ? String(erro.conflito) : null,
    falhaPassageira: (erro: unknown) => !(typeof erro === "object" && erro !== null && "recusa" in erro),
    falharNaProxima(tipo: Falha) {
      proximaFalha = tipo;
    },
    mudarPorFora(conteudo: string) {
      conteudoNoDisco = conteudo;
      versaoNoDisco = "por-fora";
    },
    conteudo: () => conteudoNoDisco,
    gravacoes: () => gravacoes,
  };
}

/**
 * Salvamento ligado ao disco e ao relógio de mentira, registrando situações e
 * erros. `sobrevive` diz se uma gravação termina com a janela fechando (é o
 * caso das notas pequenas; as grandes não cabem no pedido que sobrevive).
 */
function montar({ sobrevive = true } = {}) {
  const relogio = temporizadorManual();
  const disco = discoFalso();
  const situacoes: SituacaoSalvamento[] = [];
  const erros: unknown[] = [];
  const salvamento = criarSalvamento({
    versaoInicial: "v0",
    gravar: disco.gravar,
    versaoDoConflito: disco.versaoDoConflito,
    falhaPassageira: disco.falhaPassageira,
    sobreviveAoFechamento: () => sobrevive,
    aoMudarSituacao: (situacao, erro) => {
      situacoes.push(situacao);
      if (erro !== undefined) {
        erros.push(erro);
      }
    },
    esperaMs: 800,
    esperaNovaTentativaMs: 5000,
    temporizador: relogio.temporizador,
  });
  return { relogio, disco, situacoes, erros, salvamento };
}

/** Deixa as promessas encadeadas andarem. */
const andarFila = () => new Promise((resolver) => setTimeout(resolver, 0));

// ---------------------------------------------------------------------------
// Digitar não grava a cada tecla: cada mudança reinicia a espera de 800 ms, e
// só o último texto vai para o disco. "Descarregar" (trocar de nota, Ctrl+S,
// fechar a janela) grava na hora o que estiver pendente.
// ---------------------------------------------------------------------------

describe("salvamento automático", () => {
  test("várias mudanças seguidas viram uma gravação, com o último texto", async () => {
    const { relogio, disco, situacoes, salvamento } = montar();

    salvamento.alterado("a");
    salvamento.alterado("ab");
    salvamento.alterado("abc");
    expect(relogio.pendentes()).toEqual([800]);

    relogio.dispararTodas();
    await andarFila();

    expect(disco.gravacoes()).toBe(1);
    expect(disco.conteudo()).toBe("abc");
    expect(salvamento.conteudoPendente()).toBeNull();
    expect(situacoes.at(-1)).toBe("salvo");
  });

  test("descarregar grava na hora sem esperar", async () => {
    const { relogio, disco, salvamento } = montar();

    salvamento.alterado("urgente");
    await salvamento.descarregar();

    expect(disco.conteudo()).toBe("urgente");
    expect(relogio.pendentes()).toEqual([]);
  });

  test("texto digitado durante uma gravação é gravado logo depois, com a versão nova", async () => {
    const { disco, salvamento } = montar();

    salvamento.alterado("primeiro");
    const primeiraDescarga = salvamento.descarregar();
    salvamento.alterado("segundo");
    await primeiraDescarga;
    await salvamento.descarregar();

    expect(disco.conteudo()).toBe("segundo");
    expect(disco.gravacoes()).toBe(2);
    expect(salvamento.versao()).toBe("v2");
  });

  test("sem nada pendente, descarregar não grava", async () => {
    const { disco, salvamento } = montar();
    await salvamento.descarregar();
    expect(disco.gravacoes()).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Falha de gravação nunca perde o texto. Se o servidor não respondeu, o texto
// continua pendente e uma nova tentativa é agendada para 5 s. Se o servidor
// recusou (caderno sumiu, nota grande demais), repetir sozinho não adianta: a
// situação vira "recusado", com o erro, e só a próxima digitação tenta de novo.
// Se a nota mudou por fora (conflito), o salvamento para e espera a decisão do
// usuário: só "sobrescrever" grava de novo, já com a versão que está no disco.
// ---------------------------------------------------------------------------

describe("falhas", () => {
  test("erro de rede mantém o texto pendente e agenda nova tentativa", async () => {
    const { relogio, disco, situacoes, salvamento } = montar();

    disco.falharNaProxima("rede");
    salvamento.alterado("não pode sumir");
    await salvamento.descarregar();

    expect(situacoes.at(-1)).toBe("erro");
    expect(salvamento.conteudoPendente()).toBe("não pode sumir");
    expect(relogio.pendentes()).toEqual([5000]);

    relogio.dispararTodas();
    await andarFila();
    expect(disco.conteudo()).toBe("não pode sumir");
    expect(situacoes.at(-1)).toBe("salvo");
  });

  test("recusa do servidor não tenta de novo sozinha; a próxima digitação tenta", async () => {
    const { relogio, disco, situacoes, erros, salvamento } = montar();

    disco.falharNaProxima("recusa");
    salvamento.alterado("texto");
    await salvamento.descarregar();

    expect(situacoes.at(-1)).toBe("recusado");
    expect(erros.at(-1)).toEqual({ recusa: "A nota passou do tamanho máximo." });
    expect(salvamento.conteudoPendente()).toBe("texto");
    expect(relogio.pendentes()).toEqual([]);

    salvamento.alterado("texto menor");
    expect(relogio.pendentes()).toEqual([800]);
    relogio.dispararTodas();
    await andarFila();
    expect(disco.conteudo()).toBe("texto menor");
    expect(situacoes.at(-1)).toBe("salvo");
  });

  test("conflito para de gravar até o usuário decidir", async () => {
    const { relogio, disco, situacoes, salvamento } = montar();

    disco.mudarPorFora("texto de outro editor");
    salvamento.alterado("texto da tela");
    await salvamento.descarregar();

    expect(situacoes.at(-1)).toBe("conflito");
    salvamento.alterado("continuei digitando");
    await salvamento.descarregar();
    expect(relogio.pendentes()).toEqual([]);
    expect(disco.conteudo()).toBe("texto de outro editor");
    expect(salvamento.conteudoPendente()).toBe("continuei digitando");
  });

  test("sobrescrever adota a versão do disco e grava o texto da tela", async () => {
    const { disco, situacoes, salvamento } = montar();

    disco.mudarPorFora("texto de outro editor");
    salvamento.alterado("texto da tela");
    await salvamento.descarregar();
    await salvamento.sobrescrever();

    expect(disco.conteudo()).toBe("texto da tela");
    expect(situacoes.at(-1)).toBe("salvo");
  });

  test("parar cancela a espera e as novas tentativas", async () => {
    const { relogio, disco, salvamento } = montar();

    salvamento.alterado("x");
    salvamento.parar();
    expect(relogio.pendentes()).toEqual([]);

    disco.falharNaProxima("rede");
    await salvamento.descarregar();
    expect(relogio.pendentes()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Fechar a janela com texto pendente grava na hora, pelo mesmo caminho das
// outras gravações: se a janela não fechar (o usuário cancelou), a versão nova
// já foi adotada e a gravação seguinte não dá conflito falso. O navegador só
// pede confirmação quando algo pode se perder: texto que não saiu, gravação que
// não sobrevive ao fechamento (nota grande), servidor que acabou de falhar ou
// conflito sem resposta.
// ---------------------------------------------------------------------------

describe("fechar a janela", () => {
  test("texto pendente sai na hora, sem confirmação, e a gravação seguinte não dá conflito", async () => {
    const { relogio, disco, situacoes, salvamento } = montar();

    salvamento.alterado("última frase");
    expect(salvamento.descarregarAoSair()).toBe(false);
    expect(disco.gravacoes()).toBe(1);
    expect(relogio.pendentes()).toEqual([]);

    await andarFila();
    salvamento.alterado("a janela não fechou");
    await salvamento.descarregar();

    expect(disco.conteudo()).toBe("a janela não fechou");
    expect(situacoes).not.toContain("conflito");
  });

  test("sem nada pendente, não grava nem pede confirmação", () => {
    const { disco, salvamento } = montar();
    expect(salvamento.descarregarAoSair()).toBe(false);
    expect(disco.gravacoes()).toBe(0);
  });

  test("nota grande demais para o pedido que sobrevive ao fechamento pede confirmação", () => {
    const { salvamento } = montar({ sobrevive: false });
    salvamento.alterado("texto enorme");
    expect(salvamento.descarregarAoSair()).toBe(true);
  });

  test("depois de uma falha do servidor, pede confirmação", async () => {
    const { disco, salvamento } = montar();
    disco.falharNaProxima("rede");
    salvamento.alterado("texto");
    await salvamento.descarregar();

    expect(salvamento.descarregarAoSair()).toBe(true);
  });

  test("texto digitado durante uma gravação pede confirmação", async () => {
    const { salvamento } = montar();
    salvamento.alterado("primeiro");
    const primeiraDescarga = salvamento.descarregar();
    salvamento.alterado("segundo");

    expect(salvamento.descarregarAoSair()).toBe(true);
    await primeiraDescarga;
  });

  test("conflito sem resposta pede confirmação e não grava", async () => {
    const { disco, salvamento } = montar();
    disco.mudarPorFora("de outro editor");
    salvamento.alterado("da tela");
    await salvamento.descarregar();
    const gravacoesAntes = disco.gravacoes();

    expect(salvamento.descarregarAoSair()).toBe(true);
    expect(disco.gravacoes()).toBe(gravacoesAntes);
  });
});
