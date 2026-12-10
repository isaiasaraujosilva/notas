import { criarNota, excluirNota, lerNota, listarNotas, renomearNota, salvarNota } from "../notas.ts";
import { campoTexto, campoTextoOpcional, lerCorpoJson } from "./corpo.ts";
import type { Manipulador, RequisicaoComParametros } from "./manipuladores.ts";
import { respostaJson } from "./respostas.ts";

/** Caderno e título que vieram na URL (o Bun já os decodifica). */
function alvo(requisicao: RequisicaoComParametros) {
  return { caderno: requisicao.params.caderno ?? "", titulo: requisicao.params.titulo ?? "" };
}

/** GET /api/cadernos/:caderno/notas */
export function rotaListarNotas(raiz: string): Manipulador {
  return async (requisicao) => respostaJson(await listarNotas(raiz, alvo(requisicao).caderno));
}

/** POST /api/cadernos/:caderno/notas  {titulo?} */
export function rotaCriarNota(raiz: string): Manipulador {
  return async (requisicao) => {
    const corpo = await lerCorpoJson(requisicao);
    const nota = await criarNota(raiz, alvo(requisicao).caderno, campoTextoOpcional(corpo, "titulo"));
    return respostaJson(nota, 201);
  };
}

/** GET /api/cadernos/:caderno/notas/:titulo */
export function rotaLerNota(raiz: string): Manipulador {
  return async (requisicao) => {
    const { caderno, titulo } = alvo(requisicao);
    return respostaJson(await lerNota(raiz, caderno, titulo));
  };
}

/** PUT /api/cadernos/:caderno/notas/:titulo  {conteudo, versao} */
export function rotaSalvarNota(raiz: string): Manipulador {
  return async (requisicao) => {
    const { caderno, titulo } = alvo(requisicao);
    const corpo = await lerCorpoJson(requisicao);
    const salva = await salvarNota(raiz, caderno, titulo, campoTexto(corpo, "conteudo"), campoTexto(corpo, "versao"));
    return respostaJson(salva);
  };
}

/** PATCH /api/cadernos/:caderno/notas/:titulo  {titulo} */
export function rotaRenomearNota(raiz: string): Manipulador {
  return async (requisicao) => {
    const { caderno, titulo } = alvo(requisicao);
    const corpo = await lerCorpoJson(requisicao);
    return respostaJson(await renomearNota(raiz, caderno, titulo, campoTexto(corpo, "titulo")));
  };
}

/** DELETE /api/cadernos/:caderno/notas/:titulo */
export function rotaExcluirNota(raiz: string, agora: () => Date): Manipulador {
  return async (requisicao) => {
    const { caderno, titulo } = alvo(requisicao);
    await excluirNota(raiz, caderno, titulo, agora());
    return new Response(null, { status: 204 });
  };
}
