// Estado da tela num lugar só. Os painéis assinam e se redesenham quando a
// parte que lhes interessa muda.

export type Loja<Estado> = {
  obter(): Estado;
  atualizar(mudancas: Partial<Estado>): void;
  /** Chama o ouvinte a cada atualização; devolve a função que cancela. */
  assinar(ouvinte: (estado: Estado) => void): () => void;
};

export function criarLoja<Estado extends object>(inicial: Estado): Loja<Estado> {
  let estado = inicial;
  const ouvintes = new Set<(estado: Estado) => void>();
  return {
    obter: () => estado,
    atualizar(mudancas) {
      estado = { ...estado, ...mudancas };
      for (const ouvinte of ouvintes) {
        ouvinte(estado);
      }
    },
    assinar(ouvinte) {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },
  };
}

/**
 * Assina só uma fatia do estado: o ouvinte roda na hora e depois apenas quando
 * algum valor da fatia mudar de referência.
 */
export function assinarFatia<Estado extends object, Fatia extends readonly unknown[]>(
  loja: Loja<Estado>,
  fatiar: (estado: Estado) => Fatia,
  ouvinte: (estado: Estado) => void,
): () => void {
  let anterior = fatiar(loja.obter());
  ouvinte(loja.obter());
  return loja.assinar((estado) => {
    const atual = fatiar(estado);
    const mudou = atual.some((valor, posicao) => !Object.is(valor, anterior[posicao]));
    anterior = atual;
    if (mudou) {
      ouvinte(estado);
    }
  });
}
