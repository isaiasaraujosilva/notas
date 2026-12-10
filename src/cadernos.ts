// Cadernos: as subpastas diretas da pasta das notas.

import { mkdir, readdir, rename, stat } from "node:fs/promises";
import { caminhoDoCaderno, tituloDoArquivo } from "./caminhos.ts";
import { ErroNotas } from "./erros.ts";
import { moverParaLixeira } from "./lixeira.ts";
import { nomeExistenteSeguro, validarNomeNovo } from "./nomes.ts";
import type { CadernoResumo } from "./tipos.ts";

const ORDEM_ALFABETICA = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

/** Cadernos em ordem alfabética, com quantas notas cada um tem. */
export async function listarCadernos(raiz: string): Promise<CadernoResumo[]> {
  const nomes = await nomesDosCadernos(raiz);
  const cadernos = await Promise.all(
    nomes.map(async (nome) => ({ nome, quantidadeNotas: await contarNotas(raiz, nome) })),
  );
  return cadernos.sort((primeiro, segundo) => ORDEM_ALFABETICA.compare(primeiro.nome, segundo.nome));
}

/** Cria a pasta de um caderno novo. */
export async function criarCaderno(raiz: string, digitado: string): Promise<CadernoResumo> {
  const nome = validarNomeNovo(digitado);
  await exigirNomeLivre(raiz, nome, null);
  try {
    await mkdir(caminhoDoCaderno(raiz, nome));
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === "EEXIST") {
      throw jaExiste(nome);
    }
    throw erro;
  }
  return { nome, quantidadeNotas: 0 };
}

/** Renomeia a pasta do caderno; as notas vão junto. */
export async function renomearCaderno(raiz: string, atual: string, digitado: string): Promise<CadernoResumo> {
  const origem = await exigirCaderno(raiz, atual);
  const novo = validarNomeNovo(digitado);
  if (novo !== atual) {
    await exigirNomeLivre(raiz, novo, atual);
    await rename(origem, caminhoDoCaderno(raiz, novo));
  }
  return { nome: novo, quantidadeNotas: await contarNotas(raiz, novo) };
}

/** Manda o caderno inteiro, com as notas, para a lixeira. */
export async function excluirCaderno(raiz: string, nome: string, momento: Date): Promise<void> {
  const origem = await exigirCaderno(raiz, nome);
  await moverParaLixeira(raiz, origem, [nome], momento);
}

/** Caminho da pasta de um caderno que precisa existir. */
export async function exigirCaderno(raiz: string, nome: string): Promise<string> {
  const caminho = caminhoDoCaderno(raiz, nome);
  const informacoes = await stat(caminho).catch(() => null);
  if (!informacoes?.isDirectory()) {
    throw new ErroNotas("nao-encontrado", `O caderno "${nome}" não existe mais.`);
  }
  return caminho;
}

async function nomesDosCadernos(raiz: string): Promise<string[]> {
  const entradas = await readdir(raiz, { withFileTypes: true });
  return entradas
    .filter((entrada) => entrada.isDirectory() && nomeExistenteSeguro(entrada.name))
    .map((entrada) => entrada.name);
}

async function contarNotas(raiz: string, caderno: string): Promise<number> {
  const entradas = await readdir(caminhoDoCaderno(raiz, caderno), { withFileTypes: true });
  return entradas.filter((entrada) => entrada.isFile() && tituloDoArquivo(entrada.name) !== null).length;
}

/**
 * Recusa um nome que já existe na raiz, sem diferenciar caixa: "trabalho" ao
 * lado de "Trabalho" colidiria ao baixar a pasta do Drive no Windows ou no
 * macOS. `ignorar` é o próprio caderno sendo renomeado (trocar só a caixa pode).
 */
async function exigirNomeLivre(raiz: string, nome: string, ignorar: string | null): Promise<void> {
  const entradas = await readdir(raiz);
  const colide = entradas.some(
    (existente) => existente !== ignorar && existente.toLowerCase() === nome.toLowerCase(),
  );
  if (colide) {
    throw jaExiste(nome);
  }
}

function jaExiste(nome: string): ErroNotas {
  return new ErroNotas("ja-existe", `Já existe um caderno chamado "${nome}".`);
}
