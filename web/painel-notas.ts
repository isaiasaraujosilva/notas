// Coluna do meio: as notas do caderno selecionado, da mais recente para a
// mais antiga, com data e começo do texto.

import type { NotaResumo } from "../src/tipos.ts";
import type { AcoesNotas } from "./acoes-notas.ts";
import { formatarDataCurta } from "./datas.ts";
import { botaoIcone, elemento, reconciliarLista } from "./dom.ts";
import type { EstadoDaTela } from "./estado.ts";
import { ICONE_MAIS } from "./icones.ts";
import { type Loja, assinarFatia } from "./loja.ts";

function itemDaNota(nota: NotaResumo, selecionada: boolean, agora: Date, acoes: AcoesNotas): HTMLLIElement {
  const abrir = elemento(
    "button",
    {
      classe: "item-nota",
      atributos: { type: "button", "aria-current": selecionada ? "true" : "false" },
      aoClicar: () => void acoes.abrirNota(nota.titulo),
    },
    [
      elemento("span", { classe: "nota-titulo", texto: nota.titulo }),
      elemento("time", {
        classe: "nota-data",
        texto: formatarDataCurta(nota.modificadaEm, agora),
        atributos: { datetime: nota.modificadaEm },
      }),
      elemento("span", {
        classe: nota.resumo ? "nota-resumo" : "nota-resumo nota-resumo-vazio",
        texto: nota.resumo || "Nota vazia",
      }),
    ],
  );
  return elemento("li", { classe: selecionada ? "item item-selecionado" : "item" }, [abrir]);
}

function listaVazia(temCaderno: boolean, acoes: AcoesNotas): HTMLLIElement {
  if (!temCaderno) {
    return elemento("li", { classe: "vazio" }, [elemento("p", { texto: "Escolha ou crie um caderno." })]);
  }
  return elemento("li", { classe: "vazio" }, [
    elemento("p", { texto: "Nenhuma nota neste caderno." }),
    elemento("button", {
      classe: "botao botao-principal",
      texto: "Criar uma nota",
      atributos: { type: "button" },
      aoClicar: () => void acoes.criarNota(),
    }),
  ]);
}

export function montarPainelNotas(painel: HTMLElement, loja: Loja<EstadoDaTela>, acoes: AcoesNotas): void {
  const titulo = elemento("h2", { texto: "Notas" });
  const novaNota = botaoIcone(ICONE_MAIS, "Nova nota", () => void acoes.criarNota());
  const lista = elemento("ul", { classe: "lista" });
  painel.append(elemento("header", { classe: "cabecalho-coluna" }, [titulo, novaNota]), lista);

  assinarFatia(
    loja,
    (estado) => [estado.notas, estado.cadernoSelecionado, estado.notaAberta?.titulo, estado.notaAberta?.caderno] as const,
    (estado) => {
      const caderno = estado.cadernoSelecionado;
      titulo.textContent = caderno ?? "Notas";
      novaNota.disabled = caderno === null;
      if (estado.notas.length === 0) {
        reconciliarLista(lista, [caderno !== null], (temCaderno) => `vazio:${temCaderno}`, (temCaderno) =>
          listaVazia(temCaderno, acoes),
        );
        return;
      }
      const aberta = estado.notaAberta?.caderno === caderno ? estado.notaAberta?.titulo : undefined;
      const agora = new Date();
      // A data entra na chave já formatada: "hoje" vira "ontem" à meia-noite.
      reconciliarLista(
        lista,
        estado.notas,
        (nota) => JSON.stringify([nota.titulo, nota.resumo, formatarDataCurta(nota.modificadaEm, agora), nota.titulo === aberta]),
        (nota) => itemDaNota(nota, nota.titulo === aberta, agora, acoes),
      );
    },
  );
}
