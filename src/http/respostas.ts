import { ErroNotas } from "../erros.ts";
import type { CodigoErro, CorpoErro } from "../tipos.ts";

const STATUS_POR_CODIGO: Record<CodigoErro, number> = {
  "nome-invalido": 400,
  "requisicao-invalida": 400,
  proibido: 403,
  "nao-encontrado": 404,
  "ja-existe": 409,
  "conflito-versao": 409,
  interno: 500,
};

/** JSON que nunca fica em cache: a lista de notas muda o tempo todo. */
export function respostaJson(corpo: unknown, status = 200): Response {
  return Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } });
}

export function respostaDeErro(codigo: CodigoErro, mensagem: string, versaoAtual?: string): Response {
  const corpo: CorpoErro = { erro: mensagem, codigo, ...(versaoAtual ? { versaoAtual } : {}) };
  return respostaJson(corpo, STATUS_POR_CODIGO[codigo]);
}

/**
 * Erro esperado vira a resposta com a mensagem dele; erro inesperado vai para
 * o log do serviço e a tela recebe uma mensagem genérica.
 */
export function respostaDeExcecao(erro: unknown): Response {
  if (erro instanceof ErroNotas) {
    return respostaDeErro(erro.codigo, erro.message, erro.versaoAtual);
  }
  console.error("Erro inesperado:", erro);
  return respostaDeErro("interno", "Algo deu errado no servidor. Veja: journalctl --user -u notas");
}
