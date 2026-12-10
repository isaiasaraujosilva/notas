/** setTimeout/clearTimeout atrás de uma interface, para os testes controlarem o tempo. */
export type Temporizador = {
  agendar(acao: () => void, esperaMs: number): unknown;
  cancelar(identificador: unknown): void;
};

export const TEMPORIZADOR_REAL: Temporizador = {
  agendar: (acao, esperaMs) => setTimeout(acao, esperaMs),
  cancelar: (identificador) => clearTimeout(identificador as ReturnType<typeof setTimeout>),
};
