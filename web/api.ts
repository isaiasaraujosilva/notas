// Cliente da API do servidor local. Uma função por rota.

import type {
  CadernoResumo,
  CodigoErro,
  CorpoErro,
  Nota,
  NotaResumo,
  NotaSalva,
  SituacaoSincronizacao,
} from "../src/tipos.ts";

/** Erro devolvido pela API, com a mensagem pronta para a tela. */
export class ErroApi extends Error {
  readonly status: number;
  readonly codigo: CodigoErro;
  readonly versaoAtual?: string;

  constructor(status: number, corpo: CorpoErro) {
    super(corpo.erro);
    this.name = "ErroApi";
    this.status = status;
    this.codigo = corpo.codigo;
    this.versaoAtual = corpo.versaoAtual;
  }
}

/** Versão em disco quando o erro é conflito de versão; senão null. */
export function versaoDoConflito(erro: unknown): string | null {
  return erro instanceof ErroApi && erro.codigo === "conflito-versao" ? (erro.versaoAtual ?? null) : null;
}

/**
 * Falha que pode passar sozinha: o servidor não respondeu (fetch rejeita com
 * TypeError). Uma resposta de erro do servidor é recusa: repetir igual dá o
 * mesmo erro.
 */
export function falhaPassageira(erro: unknown): boolean {
  return !(erro instanceof ErroApi);
}

/**
 * O Chrome recusa pedido keepalive (o que sobrevive ao fechamento da janela)
 * com corpo acima de 64 KiB, somados os que estão em andamento. Fica uma folga.
 */
const LIMITE_PEDIDO_PERSISTENTE_BYTES = 60 * 1024;

/** Folga para o resto do corpo da gravação: chaves do JSON e a versão. */
const FOLGA_CORPO_GRAVACAO_BYTES = 200;

function tamanhoEmBytes(texto: string): number {
  return new TextEncoder().encode(texto).length;
}

/** true se a gravação deste conteúdo vai num pedido que termina mesmo com a janela fechando. */
export function gravacaoSobreviveAoFechamento(conteudo: string): boolean {
  return tamanhoEmBytes(JSON.stringify(conteudo)) + FOLGA_CORPO_GRAVACAO_BYTES <= LIMITE_PEDIDO_PERSISTENTE_BYTES;
}

export const MENSAGEM_SERVIDOR_FORA =
  "Não foi possível falar com o servidor do Notas. Ele está rodando? (systemctl --user status notas)";

/**
 * Mensagem de um erro qualquer, para mostrar ao usuário. Falha de rede no
 * fetch chega como TypeError; outros Error carregam mensagem escrita aqui.
 */
export function mensagemDoErro(erro: unknown): string {
  if (erro instanceof ErroApi) {
    return erro.message;
  }
  if (erro instanceof Error && !(erro instanceof TypeError)) {
    return erro.message;
  }
  return MENSAGEM_SERVIDOR_FORA;
}

type OpcoesRequisicao = {
  corpo?: unknown;
  /** Deixa a requisição terminar mesmo se a janela fechar, quando o corpo cabe. */
  manterViva?: boolean;
};

async function requisitar<Resposta>(metodo: string, caminho: string, opcoes: OpcoesRequisicao = {}): Promise<Resposta> {
  const corpo = opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo);
  const cabeNoPedidoPersistente = tamanhoEmBytes(corpo ?? "") <= LIMITE_PEDIDO_PERSISTENTE_BYTES;
  const resposta = await fetch(caminho, {
    method: metodo,
    headers: { "X-Notas": "1", "Content-Type": "application/json" },
    body: corpo,
    keepalive: opcoes.manterViva === true && cabeNoPedidoPersistente,
  });
  if (resposta.status === 204) {
    return undefined as Resposta;
  }
  const corpoDaResposta: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    throw new ErroApi(
      resposta.status,
      ehCorpoErro(corpoDaResposta) ? corpoDaResposta : { erro: `Erro ${resposta.status}.`, codigo: "interno" },
    );
  }
  return corpoDaResposta as Resposta;
}

function ehCorpoErro(corpo: unknown): corpo is CorpoErro {
  return typeof corpo === "object" && corpo !== null && typeof (corpo as CorpoErro).erro === "string";
}

const parte = encodeURIComponent;
const rotaCaderno = (caderno: string) => `/api/cadernos/${parte(caderno)}`;
const rotaNotas = (caderno: string) => `${rotaCaderno(caderno)}/notas`;
const rotaNota = (caderno: string, titulo: string) => `${rotaNotas(caderno)}/${parte(titulo)}`;

export const listarCadernos = () => requisitar<CadernoResumo[]>("GET", "/api/cadernos");

export const criarCaderno = (nome: string) => requisitar<CadernoResumo>("POST", "/api/cadernos", { corpo: { nome } });

export const renomearCaderno = (atual: string, nome: string) =>
  requisitar<CadernoResumo>("PATCH", rotaCaderno(atual), { corpo: { nome } });

export const excluirCaderno = (nome: string) => requisitar<void>("DELETE", rotaCaderno(nome));

export const listarNotas = (caderno: string) => requisitar<NotaResumo[]>("GET", rotaNotas(caderno));

export const criarNota = (caderno: string) => requisitar<Nota>("POST", rotaNotas(caderno), { corpo: {} });

export const lerNota = (caderno: string, titulo: string) => requisitar<Nota>("GET", rotaNota(caderno, titulo));

// Toda gravação vai num pedido que sobrevive ao fechamento da janela (quando
// cabe): fechar logo depois de digitar não deixa a última frase para trás.
export const salvarNota = (caderno: string, titulo: string, conteudo: string, versao: string) =>
  requisitar<NotaSalva>("PUT", rotaNota(caderno, titulo), { corpo: { conteudo, versao }, manterViva: true });

export const renomearNota = (caderno: string, atual: string, titulo: string) =>
  requisitar<Nota>("PATCH", rotaNota(caderno, atual), { corpo: { titulo } });

export const excluirNota = (caderno: string, titulo: string) => requisitar<void>("DELETE", rotaNota(caderno, titulo));

export const verSincronizacao = () => requisitar<SituacaoSincronizacao>("GET", "/api/sincronizacao");

export const sincronizarAgora = () => requisitar<SituacaoSincronizacao>("POST", "/api/sincronizacao");
