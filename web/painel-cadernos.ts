// Coluna da esquerda: a lista de cadernos.

import type { CadernoResumo } from "../src/tipos.ts";
import type { AcoesCadernos } from "./acoes-cadernos.ts";
import { botaoIcone, elemento, icone, reconciliarLista } from "./dom.ts";
import type { EstadoDaTela } from "./estado.ts";
import { ICONE_CADERNO, ICONE_LAPIS, ICONE_LIXEIRA, ICONE_MAIS } from "./icones.ts";
import { type Loja, assinarFatia } from "./loja.ts";

function itemDoCaderno(caderno: CadernoResumo, selecionado: boolean, acoes: AcoesCadernos): HTMLLIElement {
  const abrir = elemento(
    "button",
    {
      classe: "item-principal",
      atributos: { type: "button", "aria-current": selecionado ? "true" : "false" },
      aoClicar: () => void acoes.selecionarCaderno(caderno.nome),
    },
    [
      icone(ICONE_CADERNO),
      elemento("span", { classe: "item-nome", texto: caderno.nome }),
      elemento("span", { classe: "item-contagem", texto: String(caderno.quantidadeNotas) }),
    ],
  );
  const extras = elemento("span", { classe: "item-acoes" }, [
    botaoIcone(ICONE_LAPIS, `Renomear "${caderno.nome}"`, () => void acoes.renomearCaderno(caderno.nome)),
    botaoIcone(ICONE_LIXEIRA, `Excluir "${caderno.nome}"`, () => void acoes.excluirCaderno(caderno.nome)),
  ]);
  return elemento("li", { classe: selecionado ? "item item-selecionado" : "item" }, [abrir, extras]);
}

function listaVazia(acoes: AcoesCadernos): HTMLLIElement {
  return elemento("li", { classe: "vazio" }, [
    elemento("p", { texto: "Nenhum caderno ainda." }),
    elemento("button", {
      classe: "botao botao-principal",
      texto: "Criar o primeiro caderno",
      atributos: { type: "button" },
      aoClicar: () => void acoes.criarCaderno(),
    }),
  ]);
}

export function montarPainelCadernos(painel: HTMLElement, loja: Loja<EstadoDaTela>, acoes: AcoesCadernos): void {
  const lista = elemento("ul", { classe: "lista" });
  painel.append(
    elemento("header", { classe: "cabecalho-coluna" }, [
      elemento("h2", { texto: "Cadernos" }),
      botaoIcone(ICONE_MAIS, "Novo caderno", () => void acoes.criarCaderno()),
    ]),
    lista,
  );
  assinarFatia(
    loja,
    (estado) => [estado.cadernos, estado.cadernoSelecionado] as const,
    (estado) => {
      if (estado.cadernos.length === 0) {
        reconciliarLista(lista, ["vazio"], (chave) => chave, () => listaVazia(acoes));
        return;
      }
      const selecionado = estado.cadernoSelecionado;
      reconciliarLista(
        lista,
        estado.cadernos,
        (caderno) => JSON.stringify([caderno.nome, caderno.quantidadeNotas, caderno.nome === selecionado]),
        (caderno) => itemDoCaderno(caderno, caderno.nome === selecionado, acoes),
      );
    },
  );
}
