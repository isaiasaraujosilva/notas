// Embrulhos comuns a toda rota da API: proteção, tradução de erro e aviso de
// mudança para a sincronização.

import { respostaDeErro, respostaDeExcecao } from "./respostas.ts";
import { motivoDeRecusa } from "./seguranca.ts";

export type RequisicaoComParametros = Request & { params: Record<string, string> };
export type Manipulador = (requisicao: RequisicaoComParametros) => Promise<Response>;

/** Recusa o que não vem da página do Notas e transforma exceção em resposta. */
export function protegido(porta: () => number, manipulador: Manipulador): Manipulador {
  return async (requisicao) => {
    const motivo = motivoDeRecusa(requisicao, porta());
    if (motivo !== null) {
      return respostaDeErro("proibido", motivo);
    }
    try {
      return await manipulador(requisicao);
    } catch (erro) {
      return respostaDeExcecao(erro);
    }
  };
}

/** Depois de uma alteração bem-sucedida, avisa a sincronização. */
export function alterando(avisarMudanca: () => void, manipulador: Manipulador): Manipulador {
  return async (requisicao) => {
    const resposta = await manipulador(requisicao);
    avisarMudanca();
    return resposta;
  };
}
