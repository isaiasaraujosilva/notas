// Ajudantes pequenos para montar a página sem framework e sem innerHTML.

export type OpcoesElemento = {
  classe?: string;
  texto?: string;
  atributos?: Record<string, string>;
  aoClicar?: (evento: MouseEvent) => void;
};

/** Cria um elemento com classe, texto, atributos, clique e filhos. */
export function elemento<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  opcoes: OpcoesElemento = {},
  filhos: ReadonlyArray<Node> = [],
): HTMLElementTagNameMap[Tag] {
  const criado = document.createElement(tag);
  if (opcoes.classe) {
    criado.className = opcoes.classe;
  }
  if (opcoes.texto !== undefined) {
    criado.textContent = opcoes.texto;
  }
  for (const [nome, valor] of Object.entries(opcoes.atributos ?? {})) {
    criado.setAttribute(nome, valor);
  }
  const aoClicar = opcoes.aoClicar;
  if (aoClicar) {
    criado.addEventListener("click", (evento) => aoClicar(evento as MouseEvent));
  }
  criado.append(...filhos);
  return criado;
}

const ESPACO_SVG = "http://www.w3.org/2000/svg";

/** Ícone de traço 24×24 a partir do atributo `d` de um caminho SVG. */
export function icone(desenho: string): SVGSVGElement {
  const svg = document.createElementNS(ESPACO_SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "icone");
  const caminho = document.createElementNS(ESPACO_SVG, "path");
  caminho.setAttribute("d", desenho);
  svg.append(caminho);
  return svg;
}

/** Botão só com ícone; o rótulo vira dica e nome acessível. */
export function botaoIcone(desenho: string, rotulo: string, aoClicar: (evento: MouseEvent) => void): HTMLButtonElement {
  return elemento(
    "button",
    { classe: "botao-icone", atributos: { type: "button", title: rotulo, "aria-label": rotulo }, aoClicar },
    [icone(desenho)],
  );
}

/**
 * Deixa na lista um item por elemento de `itens`, na ordem dada. A chave
 * resume tudo o que o item mostra: um item cuja chave já está na lista é
 * reaproveitado sem ser tocado, e os outros são criados. Redesenhar com os
 * mesmos dados não mexe no documento, e um item que não mudou não sai dele:
 * um clique que começou nele (o Chrome só completa o clique se o elemento do
 * mousedown continuar lá) termina nele mesmo que a lista mude no meio.
 */
export function reconciliarLista<Item>(
  lista: HTMLElement,
  itens: readonly Item[],
  chaveDe: (item: Item) => string,
  criar: (item: Item) => HTMLElement,
): void {
  const existentes = new Map<string, HTMLElement>();
  for (const filho of Array.from(lista.children)) {
    const chave = (filho as HTMLElement).dataset.chave;
    if (chave !== undefined && !existentes.has(chave)) {
      existentes.set(chave, filho as HTMLElement);
    }
  }
  const desejados = itens.map((item) => {
    const chave = chaveDe(item);
    const reaproveitado = existentes.get(chave);
    if (reaproveitado !== undefined) {
      existentes.delete(chave);
      return reaproveitado;
    }
    const criado = criar(item);
    criado.dataset.chave = chave;
    return criado;
  });
  const ficam = new Set<Element>(desejados);
  for (const filho of Array.from(lista.children)) {
    if (!ficam.has(filho)) {
      filho.remove();
    }
  }
  desejados.forEach((desejado, posicao) => {
    const naPosicao = lista.children[posicao] ?? null;
    if (naPosicao !== desejado) {
      lista.insertBefore(desejado, naPosicao);
    }
  });
}

/** Busca um elemento que a página garante existir. */
export function exigirElemento(id: string): HTMLElement {
  const encontrado = document.getElementById(id);
  if (!encontrado) {
    throw new Error(`Elemento #${id} não está na página.`);
  }
  return encontrado;
}
