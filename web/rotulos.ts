// Textos de situação que a tela mostra: o salvamento da nota e a cópia para o
// Drive. Funções puras, para serem testadas sem navegador.

import type { SituacaoSincronizacao } from "../src/tipos.ts";
import { formatarMomento } from "./datas.ts";
import type { SituacaoSalvamento } from "./salvamento.ts";

export type Tom = "normal" | "ocupado" | "aviso" | "erro";
export type Rotulo = { texto: string; tom: Tom };

/** `mensagemDoErro` é o motivo de uma recusa do servidor, mostrado na própria situação. */
export function rotuloDoSalvamento(situacao: SituacaoSalvamento, mensagemDoErro: string | null = null): Rotulo {
  switch (situacao) {
    case "salvo":
      return { texto: "Salvo", tom: "normal" };
    case "alterado":
      return { texto: "Editando…", tom: "ocupado" };
    case "salvando":
      return { texto: "Salvando…", tom: "ocupado" };
    case "erro":
      return { texto: "Não salvou — tentando de novo", tom: "erro" };
    case "recusado":
      return { texto: `Não salvou: ${mensagemDoErro ?? "o servidor recusou"}`, tom: "erro" };
    case "conflito":
      return { texto: "Conflito — clique para resolver", tom: "erro" };
  }
}

export function rotuloDaSincronizacao(
  situacao: SituacaoSincronizacao | null,
  servidorRespondendo: boolean,
  agora: Date,
  fuso?: string,
): Rotulo {
  if (!servidorRespondendo) {
    return { texto: "Servidor do Notas fora do ar — systemctl --user restart notas", tom: "erro" };
  }
  if (situacao === null) {
    return { texto: "Google Drive: verificando…", tom: "normal" };
  }
  if (situacao.rodando) {
    return { texto: "Google Drive: sincronizando…", tom: "ocupado" };
  }
  switch (situacao.estado) {
    case "ok":
      return {
        texto: `Google Drive: sincronizado ${situacao.quando ? formatarMomento(situacao.quando, agora, fuso) : ""}`.trim(),
        tom: "normal",
      };
    case "nunca":
      return { texto: "Google Drive: ainda não sincronizado", tom: "aviso" };
    case "nao-configurado":
      // A mensagem do script já diz o que falta e o que rodar.
      return { texto: situacao.mensagem ?? "Google Drive não configurado.", tom: "aviso" };
    case "erro":
      return { texto: `Google Drive: ${situacao.mensagem ?? "erro na última cópia"}`, tom: "erro" };
  }
}
