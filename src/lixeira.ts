// Excluir nunca apaga: move para ~/Notas/.lixeira/<data-hora>/<caderno>/[nota.md],
// mantendo os nomes originais para que seja fácil devolver à mão.

import { existsSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { PASTA_LIXEIRA } from "./caminhos.ts";

/** "2026-12-10_14-32-05", no fuso do computador. */
export function carimboDeDataHora(momento: Date): string {
  const doisDigitos = (valor: number) => String(valor).padStart(2, "0");
  const data = [momento.getFullYear(), doisDigitos(momento.getMonth() + 1), doisDigitos(momento.getDate())];
  const hora = [doisDigitos(momento.getHours()), doisDigitos(momento.getMinutes()), doisDigitos(momento.getSeconds())];
  return `${data.join("-")}_${hora.join("-")}`;
}

/**
 * Move `origem` para a lixeira. `caminhoRelativo` são os nomes, a partir da
 * raiz, que o item terá dentro da pasta do carimbo (["Caderno"] ou
 * ["Caderno", "Nota.md"]). Duas exclusões no mesmo segundo ganham carimbos
 * "-2", "-3"… em vez de se sobreporem. Devolve o caminho de destino.
 */
export async function moverParaLixeira(
  raiz: string,
  origem: string,
  caminhoRelativo: readonly string[],
  momento: Date,
): Promise<string> {
  const carimbo = carimboDeDataHora(momento);
  let destino = join(raiz, PASTA_LIXEIRA, carimbo, ...caminhoRelativo);
  for (let sufixo = 2; existsSync(destino); sufixo++) {
    destino = join(raiz, PASTA_LIXEIRA, `${carimbo}-${sufixo}`, ...caminhoRelativo);
  }
  await mkdir(dirname(destino), { recursive: true });
  await rename(origem, destino);
  return destino;
}
