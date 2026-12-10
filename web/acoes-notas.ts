// O que o usuário faz com notas: abrir, criar, renomear e excluir. Cada ação
// trata os próprios erros mostrando um aviso, para os painéis só chamarem.

import * as api from "./api.ts";
import type { Dialogos } from "./dialogos.ts";
import type { EstadoDaTela } from "./estado.ts";
import type { Loja } from "./loja.ts";
import type { SessaoDeEdicao } from "./sessao.ts";

export type ContextoDasAcoes = {
  loja: Loja<EstadoDaTela>;
  sessao: SessaoDeEdicao;
  dialogos: Dialogos;
};

export type AcoesNotas = {
  recarregarNotas(): Promise<void>;
  abrirNota(titulo: string): Promise<void>;
  /** Abre a mais recente do caderno selecionado, se houver. */
  abrirPrimeiraNota(): Promise<void>;
  criarNota(): Promise<void>;
  /** true se renomeou; false se recusou (o título na tela deve voltar). */
  renomearNotaAberta(titulo: string): Promise<boolean>;
  excluirNotaAberta(): Promise<void>;
};

export function criarAcoesNotas({ loja, sessao, dialogos }: ContextoDasAcoes): AcoesNotas {
  async function comAviso(tituloDoAviso: string, acao: () => Promise<void>): Promise<void> {
    try {
      await acao();
    } catch (erro) {
      await dialogos.avisar(tituloDoAviso, api.mensagemDoErro(erro));
    }
  }

  /** Soma (ou subtrai) da contagem de notas do caderno na lista lateral. */
  function ajustarQuantidade(caderno: string, diferenca: number): void {
    const cadernos = loja.obter().cadernos.map((existente) =>
      existente.nome === caderno ? { ...existente, quantidadeNotas: existente.quantidadeNotas + diferenca } : existente,
    );
    loja.atualizar({ cadernos });
  }

  async function recarregarNotas(): Promise<void> {
    const caderno = loja.obter().cadernoSelecionado;
    const notas = caderno === null ? [] : await api.listarNotas(caderno);
    if (loja.obter().cadernoSelecionado === caderno) {
      loja.atualizar({ notas });
    }
  }

  async function abrirNota(titulo: string): Promise<void> {
    const caderno = loja.obter().cadernoSelecionado;
    const aberta = sessao.aberta();
    if (caderno === null || (aberta?.caderno === caderno && aberta.titulo === titulo)) {
      return;
    }
    await comAviso("Não foi possível abrir a nota", async () => {
      if (await sessao.fechar()) {
        sessao.abrir(await api.lerNota(caderno, titulo));
      }
    });
  }

  async function abrirPrimeiraNota(): Promise<void> {
    const primeira = loja.obter().notas[0];
    if (primeira) {
      await abrirNota(primeira.titulo);
    }
  }

  async function criarNota(): Promise<void> {
    const caderno = loja.obter().cadernoSelecionado;
    if (caderno === null) {
      return;
    }
    await comAviso("Não foi possível criar a nota", async () => {
      if (!(await sessao.fechar())) {
        return;
      }
      const nota = await api.criarNota(caderno);
      ajustarQuantidade(caderno, 1);
      await recarregarNotas();
      sessao.abrir(nota, { focarTitulo: true });
    });
  }

  async function renomearNotaAberta(digitado: string): Promise<boolean> {
    const aberta = sessao.aberta();
    if (aberta === null) {
      return false;
    }
    if (digitado.trim() === aberta.titulo) {
      return true;
    }
    if (!(await sessao.descarregar())) {
      await dialogos.avisar("Não foi possível renomear", "A nota ainda não foi gravada. Tente de novo em instantes.");
      return false;
    }
    try {
      const nota = await api.renomearNota(aberta.caderno, aberta.titulo, digitado);
      sessao.alvoRenomeado(aberta, { caderno: aberta.caderno, titulo: nota.titulo });
      await recarregarNotas();
      return true;
    } catch (erro) {
      await dialogos.avisar("Não foi possível renomear", api.mensagemDoErro(erro));
      return false;
    }
  }

  async function excluirNotaAberta(): Promise<void> {
    const aberta = sessao.aberta();
    if (aberta === null) {
      return;
    }
    const confirmado = await dialogos.confirmar({
      titulo: "Excluir nota",
      mensagem: `"${aberta.titulo}" vai para a lixeira (pasta oculta ~/Notas/.lixeira). No Drive, fica 30 dias na lixeira de lá.`,
      textoBotao: "Excluir",
      perigoso: true,
    });
    if (!confirmado) {
      return;
    }
    await comAviso("Não foi possível excluir a nota", async () => {
      // Grava antes o último texto: é ele que deve ir para a lixeira.
      await sessao.descarregar();
      await api.excluirNota(aberta.caderno, aberta.titulo);
      sessao.descartar();
      ajustarQuantidade(aberta.caderno, -1);
      await recarregarNotas();
      await abrirPrimeiraNota();
    });
  }

  return { recarregarNotas, abrirNota, abrirPrimeiraNota, criarNota, renomearNotaAberta, excluirNotaAberta };
}
