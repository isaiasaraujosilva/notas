// Leitura e validação do corpo JSON das requisições.

import { ErroNotas } from "../erros.ts";

/** Uma nota de 5 MB já é um livro; acima disso é engano. */
export const TAMANHO_MAXIMO_CORPO = 5 * 1024 * 1024;

/** Corpo JSON que precisa ser um objeto. */
export async function lerCorpoJson(requisicao: Request): Promise<Record<string, unknown>> {
  const texto = await requisicao.text();
  if (new TextEncoder().encode(texto).length > TAMANHO_MAXIMO_CORPO) {
    throw new ErroNotas("requisicao-invalida", "A nota passou de 5 MB.");
  }
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    throw new ErroNotas("requisicao-invalida", "Corpo da requisição não é JSON.");
  }
  if (typeof corpo !== "object" || corpo === null || Array.isArray(corpo)) {
    throw new ErroNotas("requisicao-invalida", "Corpo da requisição não é um objeto.");
  }
  return corpo as Record<string, unknown>;
}

/** Campo de texto obrigatório. */
export function campoTexto(corpo: Record<string, unknown>, nome: string): string {
  const valor = corpo[nome];
  if (typeof valor !== "string") {
    throw new ErroNotas("requisicao-invalida", `Falta o campo "${nome}".`);
  }
  return valor;
}

/** Campo de texto que pode faltar. */
export function campoTextoOpcional(corpo: Record<string, unknown>, nome: string): string | undefined {
  return corpo[nome] === undefined ? undefined : campoTexto(corpo, nome);
}
