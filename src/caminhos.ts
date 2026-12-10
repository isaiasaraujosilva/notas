// Onde cada coisa mora dentro da pasta das notas. Todo caminho montado a
// partir de um nome passa por aqui, e nenhum sai da raiz.

import { join, resolve, sep } from "node:path";
import { ErroNotas } from "./erros.ts";
import { nomeExistenteSeguro } from "./nomes.ts";

export const EXTENSAO_NOTA = ".md";
/** Pasta oculta para onde vai o que se exclui; não vai para o Drive. */
export const PASTA_LIXEIRA = ".lixeira";
/** Arquivo que marca a raiz verdadeira; sem ele a sincronização não roda. */
export const ARQUIVO_MARCA = ".notas";

/** Caminho da pasta de um caderno. */
export function caminhoDoCaderno(raiz: string, caderno: string): string {
  exigirNomeSeguro(caderno, "Caderno não encontrado.");
  return dentroDaRaiz(raiz, join(raiz, caderno));
}

/** Caminho do arquivo `.md` de uma nota. */
export function caminhoDaNota(raiz: string, caderno: string, titulo: string): string {
  exigirNomeSeguro(titulo, "Nota não encontrada.");
  return dentroDaRaiz(raiz, join(caminhoDoCaderno(raiz, caderno), `${titulo}${EXTENSAO_NOTA}`));
}

/** Título de uma nota a partir do nome do arquivo, ou null se não for nota. */
export function tituloDoArquivo(nomeArquivo: string): string | null {
  if (!nomeArquivo.endsWith(EXTENSAO_NOTA)) {
    return null;
  }
  const titulo = nomeArquivo.slice(0, -EXTENSAO_NOTA.length);
  return nomeExistenteSeguro(titulo) ? titulo : null;
}

function exigirNomeSeguro(nome: string, mensagem: string): void {
  if (!nomeExistenteSeguro(nome)) {
    throw new ErroNotas("nao-encontrado", mensagem);
  }
}

function dentroDaRaiz(raiz: string, caminho: string): string {
  const raizResolvida = resolve(raiz);
  const caminhoResolvido = resolve(caminho);
  if (!caminhoResolvido.startsWith(raizResolvida + sep)) {
    throw new ErroNotas("nao-encontrado", "Caminho fora da pasta das notas.");
  }
  return caminhoResolvido;
}
