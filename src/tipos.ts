// Tipos que viajam entre o servidor e a página. Só tipos: nada aqui roda.

/** Um caderno na lista lateral. */
export type CadernoResumo = {
  nome: string;
  quantidadeNotas: number;
};

/** Uma nota na lista do caderno, sem o conteúdo inteiro. */
export type NotaResumo = {
  titulo: string;
  /** Data da última gravação, em ISO 8601. */
  modificadaEm: string;
  /** Começo do texto, sem marcação Markdown. */
  resumo: string;
};

/** Uma nota aberta para edição. */
export type Nota = {
  caderno: string;
  titulo: string;
  conteudo: string;
  /** Hash do conteúdo em disco; salvar exige a versão que foi lida. */
  versao: string;
  modificadaEm: string;
};

/** Resposta de uma gravação bem-sucedida. */
export type NotaSalva = {
  versao: string;
  modificadaEm: string;
};

export type EstadoSincronizacao = "ok" | "erro" | "nao-configurado" | "nunca";

/** O que a barra inferior mostra sobre o Google Drive. */
export type SituacaoSincronizacao = {
  estado: EstadoSincronizacao;
  /** Quando a última tentativa terminou, em ISO 8601; null se nunca rodou. */
  quando: string | null;
  /** Explicação para o usuário quando não está "ok". */
  mensagem: string | null;
  /** Há uma cópia para o Drive acontecendo agora. */
  rodando: boolean;
};

export type CodigoErro =
  | "nome-invalido"
  | "nao-encontrado"
  | "ja-existe"
  | "conflito-versao"
  | "requisicao-invalida"
  | "proibido"
  | "interno";

/** Corpo de toda resposta de erro da API. */
export type CorpoErro = {
  erro: string;
  codigo: CodigoErro;
  /** Só em conflito de versão: a versão que está no disco agora. */
  versaoAtual?: string;
};
