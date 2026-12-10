// Notas: os arquivos `.md` de um caderno. O título é o nome do arquivo e o
// conteúdo do arquivo é só o corpo da nota.

import { readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { exigirCaderno } from "./cadernos.ts";
import { EXTENSAO_NOTA, caminhoDaNota, tituloDoArquivo } from "./caminhos.ts";
import { ErroNotas } from "./erros.ts";
import { gravarAtomicamente } from "./escrita-atomica.ts";
import { moverParaLixeira } from "./lixeira.ts";
import { primeiroNomeLivre, validarNomeNovo } from "./nomes.ts";
import { resumirMarkdown } from "./resumo.ts";
import type { Nota, NotaResumo, NotaSalva } from "./tipos.ts";
import { versaoDoConteudo } from "./versao.ts";

export const TITULO_PADRAO = "Sem título";

/** Notas do caderno, da modificada mais recentemente para a mais antiga. */
export async function listarNotas(raiz: string, caderno: string): Promise<NotaResumo[]> {
  const titulos = await titulosDoCaderno(raiz, caderno);
  const pasta = await exigirCaderno(raiz, caderno);
  const notas = await Promise.all(titulos.map((titulo) => resumirNota(pasta, titulo)));
  return notas
    .filter((nota): nota is NotaResumo => nota !== null)
    .sort((primeira, segunda) => segunda.modificadaEm.localeCompare(primeira.modificadaEm));
}

/** Nota inteira, com a versão que salvar vai exigir. */
export async function lerNota(raiz: string, caderno: string, titulo: string): Promise<Nota> {
  await exigirCaderno(raiz, caderno);
  const caminho = caminhoDaNota(raiz, caderno, titulo);
  const [conteudo, informacoes] = await Promise.all([
    readFile(caminho, "utf8").catch(() => null),
    stat(caminho).catch(() => null),
  ]);
  if (conteudo === null || !informacoes?.isFile()) {
    throw notaNaoEncontrada(titulo);
  }
  return {
    caderno,
    titulo,
    conteudo,
    versao: versaoDoConteudo(conteudo),
    modificadaEm: informacoes.mtime.toISOString(),
  };
}

/**
 * Cria uma nota vazia. Sem título digitado, nasce "Sem título" (ou o primeiro
 * número livre); com título, recusa o que já existe.
 */
export async function criarNota(raiz: string, caderno: string, tituloDigitado?: string): Promise<Nota> {
  const existentes = await titulosDoCaderno(raiz, caderno);
  const titulo =
    tituloDigitado === undefined
      ? primeiroNomeLivre(TITULO_PADRAO, existentes)
      : exigirTituloLivre(validarNomeNovo(tituloDigitado), existentes, null);
  try {
    await writeFile(caminhoDaNota(raiz, caderno, titulo), "", { flag: "wx" });
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === "EEXIST") {
      throw jaExiste(titulo);
    }
    throw erro;
  }
  return lerNota(raiz, caderno, titulo);
}

/**
 * Grava o conteúdo se a nota em disco ainda for a versão que o cliente leu;
 * se mudou por fora, lança "conflito-versao" com a versão atual, para a tela
 * perguntar o que fazer. Se o arquivo sumiu enquanto a nota estava aberta, ele
 * é recriado: o texto que está na tela vale mais que a exclusão feita por fora.
 */
export async function salvarNota(
  raiz: string,
  caderno: string,
  titulo: string,
  conteudo: string,
  versaoEsperada: string,
): Promise<NotaSalva> {
  await exigirCaderno(raiz, caderno);
  const caminho = caminhoDaNota(raiz, caderno, titulo);
  const atual = await readFile(caminho, "utf8").catch(() => null);
  if (atual !== null && versaoDoConteudo(atual) !== versaoEsperada) {
    throw new ErroNotas(
      "conflito-versao",
      `A nota "${titulo}" foi alterada fora do programa.`,
      versaoDoConteudo(atual),
    );
  }
  await gravarAtomicamente(caminho, conteudo);
  const informacoes = await stat(caminho);
  return { versao: versaoDoConteudo(conteudo), modificadaEm: informacoes.mtime.toISOString() };
}

/** Renomeia o arquivo da nota. Trocar só a caixa das letras pode. */
export async function renomearNota(
  raiz: string,
  caderno: string,
  atual: string,
  tituloDigitado: string,
): Promise<Nota> {
  const existentes = await titulosDoCaderno(raiz, caderno);
  if (!existentes.includes(atual)) {
    throw notaNaoEncontrada(atual);
  }
  const novo = exigirTituloLivre(validarNomeNovo(tituloDigitado), existentes, atual);
  if (novo !== atual) {
    await rename(caminhoDaNota(raiz, caderno, atual), caminhoDaNota(raiz, caderno, novo));
  }
  return lerNota(raiz, caderno, novo);
}

/** Manda a nota para a lixeira. */
export async function excluirNota(raiz: string, caderno: string, titulo: string, momento: Date): Promise<void> {
  await exigirCaderno(raiz, caderno);
  const caminho = caminhoDaNota(raiz, caderno, titulo);
  const informacoes = await stat(caminho).catch(() => null);
  if (!informacoes?.isFile()) {
    throw notaNaoEncontrada(titulo);
  }
  await moverParaLixeira(raiz, caminho, [caderno, `${titulo}${EXTENSAO_NOTA}`], momento);
}

async function titulosDoCaderno(raiz: string, caderno: string): Promise<string[]> {
  const pasta = await exigirCaderno(raiz, caderno);
  const entradas = await readdir(pasta, { withFileTypes: true });
  return entradas
    .filter((entrada) => entrada.isFile())
    .map((entrada) => tituloDoArquivo(entrada.name))
    .filter((titulo): titulo is string => titulo !== null);
}

/** Resumo de uma nota, ou null se o arquivo sumiu entre a listagem e a leitura. */
async function resumirNota(pasta: string, titulo: string): Promise<NotaResumo | null> {
  const caminho = join(pasta, `${titulo}${EXTENSAO_NOTA}`);
  try {
    const [conteudo, informacoes] = await Promise.all([readFile(caminho, "utf8"), stat(caminho)]);
    return { titulo, modificadaEm: informacoes.mtime.toISOString(), resumo: resumirMarkdown(conteudo) };
  } catch {
    return null;
  }
}

/**
 * Recusa título que já existe no caderno, sem diferenciar caixa (pelo mesmo
 * motivo dos cadernos). `ignorar` é a própria nota sendo renomeada.
 */
function exigirTituloLivre(titulo: string, existentes: readonly string[], ignorar: string | null): string {
  const colide = existentes.some(
    (existente) => existente !== ignorar && existente.toLowerCase() === titulo.toLowerCase(),
  );
  if (colide) {
    throw jaExiste(titulo);
  }
  return titulo;
}

function notaNaoEncontrada(titulo: string): ErroNotas {
  return new ErroNotas("nao-encontrado", `A nota "${titulo}" não existe mais.`);
}

function jaExiste(titulo: string): ErroNotas {
  return new ErroNotas("ja-existe", `Já existe uma nota chamada "${titulo}" neste caderno.`);
}
