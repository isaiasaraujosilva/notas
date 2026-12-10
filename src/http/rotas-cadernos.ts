import { criarCaderno, excluirCaderno, listarCadernos, renomearCaderno } from "../cadernos.ts";
import { campoTexto, lerCorpoJson } from "./corpo.ts";
import type { Manipulador } from "./manipuladores.ts";
import { respostaJson } from "./respostas.ts";

/** GET /api/cadernos */
export function rotaListarCadernos(raiz: string): Manipulador {
  return async () => respostaJson(await listarCadernos(raiz));
}

/** POST /api/cadernos  {nome} */
export function rotaCriarCaderno(raiz: string): Manipulador {
  return async (requisicao) => {
    const corpo = await lerCorpoJson(requisicao);
    return respostaJson(await criarCaderno(raiz, campoTexto(corpo, "nome")), 201);
  };
}

/** PATCH /api/cadernos/:caderno  {nome} */
export function rotaRenomearCaderno(raiz: string): Manipulador {
  return async (requisicao) => {
    const corpo = await lerCorpoJson(requisicao);
    return respostaJson(await renomearCaderno(raiz, requisicao.params.caderno ?? "", campoTexto(corpo, "nome")));
  };
}

/** DELETE /api/cadernos/:caderno */
export function rotaExcluirCaderno(raiz: string, agora: () => Date): Manipulador {
  return async (requisicao) => {
    await excluirCaderno(raiz, requisicao.params.caderno ?? "", agora());
    return new Response(null, { status: 204 });
  };
}
