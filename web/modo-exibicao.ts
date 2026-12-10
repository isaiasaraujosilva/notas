// Editar, dividido ou visualizar. A escolha fica guardada no navegador.

export type ModoExibicao = "editar" | "dividido" | "visualizar";

export const MODOS: ReadonlyArray<{ modo: ModoExibicao; texto: string }> = [
  { modo: "editar", texto: "Editar" },
  { modo: "dividido", texto: "Dividido" },
  { modo: "visualizar", texto: "Visualizar" },
];

const CHAVE = "notas.modoExibicao";

/** Modo guardado; sem escolha anterior, dividido em tela larga e editar em estreita. */
export function modoGuardado(larguraDaJanela: number): ModoExibicao {
  const guardado = localStorage.getItem(CHAVE);
  if (MODOS.some((opcao) => opcao.modo === guardado)) {
    return guardado as ModoExibicao;
  }
  return larguraDaJanela >= 1200 ? "dividido" : "editar";
}

export function guardarModo(modo: ModoExibicao): void {
  localStorage.setItem(CHAVE, modo);
}
