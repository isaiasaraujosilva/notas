import type { CadernoResumo, NotaResumo, SituacaoSincronizacao } from "../src/tipos.ts";
import type { SituacaoSalvamento } from "./salvamento.ts";

/** A nota no editor. O texto digitado vive no editor e no salvamento, não aqui. */
export type NotaAberta = {
  caderno: string;
  titulo: string;
  /** Texto de quando a nota foi aberta. */
  conteudo: string;
  /** Muda a cada abertura: é assim que o editor sabe que deve trocar o texto. */
  abertura: number;
  /** Nota recém-criada: o editor põe o foco no título para o usuário digitar. */
  focarTitulo: boolean;
};

export type EstadoDaTela = {
  cadernos: CadernoResumo[];
  cadernoSelecionado: string | null;
  notas: NotaResumo[];
  notaAberta: NotaAberta | null;
  salvamento: SituacaoSalvamento;
  /** Mensagem do último erro de gravação, em "erro" e "recusado"; senão null. */
  erroDoSalvamento: string | null;
  sincronizacao: SituacaoSincronizacao | null;
  servidorRespondendo: boolean;
};

export const ESTADO_INICIAL: EstadoDaTela = {
  cadernos: [],
  cadernoSelecionado: null,
  notas: [],
  notaAberta: null,
  salvamento: "salvo",
  erroDoSalvamento: null,
  sincronizacao: null,
  servidorRespondendo: true,
};
