import { describe, expect, test } from "bun:test";
import { JSDOM } from "jsdom";
import { reconciliarLista } from "./dom.ts";

const documento = new JSDOM("").window.document;

/** Lista nova e uma função que cria <li> com o texto, contando as criações. */
function montar() {
  const lista = documento.createElement("ul");
  let criados = 0;
  const criar = (texto: string) => {
    criados++;
    const item = documento.createElement("li");
    item.textContent = texto;
    return item as unknown as HTMLElement;
  };
  const desenhar = (itens: string[]) =>
    reconciliarLista(lista as unknown as HTMLElement, itens, (texto) => texto, criar);
  return { lista, desenhar, criados: () => criados };
}

const textos = (lista: Element) => Array.from(lista.children).map((item) => item.textContent);

// ---------------------------------------------------------------------------
// Redesenhar uma lista com os mesmos dados não mexe no documento, e um item que
// não mudou continua sendo o mesmo elemento: um clique que começou nele não se
// perde quando a lista se atualiza no meio (voltar à janela recarrega as
// listas). Item que mudou é criado de novo; item que sumiu sai.
// ---------------------------------------------------------------------------

describe("reconciliarLista", () => {
  test("mesmos dados: nenhum elemento é criado nem trocado", () => {
    const { lista, desenhar, criados } = montar();
    desenhar(["a", "b", "c"]);
    const antes = Array.from(lista.children);

    desenhar(["a", "b", "c"]);

    expect(criados()).toBe(3);
    expect(Array.from(lista.children)).toEqual(antes);
  });

  test("item novo no topo: os outros continuam os mesmos elementos", () => {
    const { lista, desenhar } = montar();
    desenhar(["a", "b"]);
    const [elementoA, elementoB] = Array.from(lista.children);

    desenhar(["novo", "a", "b"]);

    expect(textos(lista)).toEqual(["novo", "a", "b"]);
    expect(lista.children[1]).toBe(elementoA);
    expect(lista.children[2]).toBe(elementoB);
  });

  test("reordena, troca o que mudou e tira o que sumiu", () => {
    const { lista, desenhar } = montar();
    desenhar(["a", "b", "c"]);
    const elementoC = lista.children[2];

    desenhar(["c", "b2"]);

    expect(textos(lista)).toEqual(["c", "b2"]);
    expect(lista.children[0]).toBe(elementoC);
  });

  test("tira o que estava na lista sem chave (o aviso de lista vazia)", () => {
    const { lista, desenhar } = montar();
    lista.append(documento.createElement("li"));

    desenhar(["a"]);

    expect(textos(lista)).toEqual(["a"]);
  });
});
