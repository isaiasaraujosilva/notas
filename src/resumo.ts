// Resumo de uma nota para a lista: o começo do texto sem a marcação Markdown.

export const TAMANHO_RESUMO = 120;

const SUBSTITUICOES: ReadonlyArray<readonly [RegExp, string]> = [
  [/```[\s\S]*?```/g, " "], // bloco de código
  [/!\[([^\]]*)\]\([^)]*\)/g, "$1"], // imagem: fica o texto alternativo
  [/\[([^\]]*)\]\([^)]*\)/g, "$1"], // link: fica o texto
  [/^\s{0,3}#{1,6}\s+/gm, ""], // título
  [/^\s{0,3}>\s?/gm, ""], // citação
  [/^\s*[-*+]\s+\[[ xX]\]\s+/gm, ""], // tarefa
  [/^\s*([-*+]|\d+[.)])\s+/gm, ""], // item de lista
  [/^\s*([-*_]\s*){3,}$/gm, " "], // linha horizontal
  [/[*_~`]+/g, ""], // ênfase, tachado, código em linha
];

/** Começo do texto da nota, sem marcação, em uma linha de até 120 caracteres. */
export function resumirMarkdown(conteudo: string): string {
  let texto = conteudo;
  for (const [padrao, troca] of SUBSTITUICOES) {
    texto = texto.replace(padrao, troca);
  }
  const umaLinha = texto.replace(/\s+/g, " ").trim();
  const caracteres = [...umaLinha];
  if (caracteres.length <= TAMANHO_RESUMO) {
    return umaLinha;
  }
  return `${caracteres.slice(0, TAMANHO_RESUMO - 1).join("").trimEnd()}…`;
}
