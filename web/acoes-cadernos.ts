// O que o usuário faz com cadernos: escolher, criar, renomear e excluir.

import * as api from "./api.ts";
import type { AcoesNotas, ContextoDasAcoes } from "./acoes-notas.ts";

const CHAVE_ULTIMO_CADERNO = "notas.ultimoCaderno";

export type AcoesCadernos = {
  /** Primeira carga: lista os cadernos e volta ao último usado. */
  iniciar(): Promise<void>;
  carregarCadernos(): Promise<void>;
  selecionarCaderno(nome: string): Promise<void>;
  criarCaderno(): Promise<void>;
  renomearCaderno(nome: string): Promise<void>;
  excluirCaderno(nome: string): Promise<void>;
};

export function criarAcoesCadernos({ loja, sessao, dialogos }: ContextoDasAcoes, acoesNotas: AcoesNotas): AcoesCadernos {
  async function comAviso(tituloDoAviso: string, acao: () => Promise<void>): Promise<void> {
    try {
      await acao();
    } catch (erro) {
      await dialogos.avisar(tituloDoAviso, api.mensagemDoErro(erro));
    }
  }

  function lembrarCaderno(nome: string | null): void {
    if (nome === null) {
      localStorage.removeItem(CHAVE_ULTIMO_CADERNO);
    } else {
      localStorage.setItem(CHAVE_ULTIMO_CADERNO, nome);
    }
  }

  async function carregarCadernos(): Promise<void> {
    const cadernos = await api.listarCadernos();
    const selecionado = loja.obter().cadernoSelecionado;
    const aindaExiste = cadernos.some((caderno) => caderno.nome === selecionado);
    loja.atualizar({ cadernos, ...(aindaExiste ? {} : { cadernoSelecionado: null, notas: [] }) });
  }

  async function selecionarCaderno(nome: string): Promise<void> {
    await comAviso("Não foi possível abrir o caderno", async () => {
      if (!(await sessao.fechar())) {
        return;
      }
      loja.atualizar({ cadernoSelecionado: nome, notas: [] });
      lembrarCaderno(nome);
      await acoesNotas.recarregarNotas();
      await acoesNotas.abrirPrimeiraNota();
    });
  }

  /** Seleciona o primeiro caderno da lista, ou nenhum se não houver. */
  async function selecionarPrimeiro(): Promise<void> {
    const primeiro = loja.obter().cadernos[0];
    if (primeiro) {
      await selecionarCaderno(primeiro.nome);
    } else {
      loja.atualizar({ cadernoSelecionado: null, notas: [] });
      lembrarCaderno(null);
    }
  }

  async function iniciar(): Promise<void> {
    await comAviso("Não foi possível carregar os cadernos", carregarCadernos);
    const ultimo = localStorage.getItem(CHAVE_ULTIMO_CADERNO);
    if (ultimo !== null && loja.obter().cadernos.some((caderno) => caderno.nome === ultimo)) {
      await selecionarCaderno(ultimo);
    } else {
      await selecionarPrimeiro();
    }
  }

  async function criarCaderno(): Promise<void> {
    let criado: string | null = null;
    const aceito = await dialogos.pedirTexto({
      titulo: "Novo caderno",
      rotulo: "Nome do caderno",
      textoBotao: "Criar",
      confirmar: async (texto) => {
        criado = (await api.criarCaderno(texto)).nome;
      },
    });
    if (!aceito || criado === null) {
      return;
    }
    const nome: string = criado;
    await comAviso("Não foi possível atualizar a lista", carregarCadernos);
    await selecionarCaderno(nome);
  }

  async function renomearCaderno(nome: string): Promise<void> {
    let renomeado: string | null = null;
    const aceito = await dialogos.pedirTexto({
      titulo: "Renomear caderno",
      rotulo: "Novo nome",
      valorInicial: nome,
      textoBotao: "Renomear",
      confirmar: async (texto) => {
        const aberta = sessao.aberta();
        const notaAbertaNele = aberta?.caderno === nome;
        // A pasta vai mudar de nome: a nota aberta precisa estar gravada antes.
        if (notaAbertaNele && !(await sessao.descarregar())) {
          throw new Error("A nota aberta ainda não foi gravada. Tente de novo em instantes.");
        }
        renomeado = (await api.renomearCaderno(nome, texto)).nome;
        if (aberta !== null && notaAbertaNele) {
          sessao.alvoRenomeado(aberta, { caderno: renomeado, titulo: aberta.titulo });
        }
      },
    });
    if (!aceito || renomeado === null) {
      return;
    }
    if (loja.obter().cadernoSelecionado === nome) {
      loja.atualizar({ cadernoSelecionado: renomeado });
      lembrarCaderno(renomeado);
    }
    await comAviso("Não foi possível atualizar a lista", carregarCadernos);
  }

  async function excluirCaderno(nome: string): Promise<void> {
    const quantidade = loja.obter().cadernos.find((caderno) => caderno.nome === nome)?.quantidadeNotas ?? 0;
    const oQueVai =
      quantidade === 0
        ? `O caderno "${nome}" vai`
        : `O caderno "${nome}" e ${quantidade === 1 ? "a nota dele vão" : `as ${quantidade} notas dele vão`}`;
    const confirmado = await dialogos.confirmar({
      titulo: "Excluir caderno",
      mensagem: `${oQueVai} para a lixeira (pasta oculta ~/Notas/.lixeira). No Drive, a cópia fica 30 dias na lixeira de lá.`,
      textoBotao: "Excluir caderno",
      perigoso: true,
    });
    if (!confirmado) {
      return;
    }
    await comAviso("Não foi possível excluir o caderno", async () => {
      const notaAbertaNele = sessao.aberta()?.caderno === nome;
      // O último texto da nota aberta vai para a lixeira junto com o caderno; e
      // ela só sai do editor depois que a exclusão deu certo.
      if (notaAbertaNele && !(await sessao.descarregar())) {
        throw new Error("A nota aberta neste caderno tem alterações que ainda não foram gravadas. Resolva isso antes de excluir o caderno.");
      }
      await api.excluirCaderno(nome);
      if (notaAbertaNele) {
        sessao.descartar();
      }
      await carregarCadernos();
      if (loja.obter().cadernoSelecionado === null) {
        await selecionarPrimeiro();
      }
    });
  }

  return { iniciar, carregarCadernos, selecionarCaderno, criarCaderno, renomearCaderno, excluirCaderno };
}
