/** Executa tarefas assíncronas uma de cada vez, na ordem em que chegam. */
export type Fila = <Resultado>(tarefa: () => Promise<Resultado>) => Promise<Resultado>;

/**
 * Fila sem paralelismo. Uma tarefa que falha não trava as seguintes. O
 * servidor põe nela toda alteração no disco: "ler a versão, comparar e
 * gravar" e "achar o primeiro nome livre e criar" só são corretos se nada
 * mais alterar a pasta no meio.
 */
export function criarFila(): Fila {
  let ultima: Promise<unknown> = Promise.resolve();
  return (tarefa) => {
    const execucao = ultima.then(() => tarefa());
    ultima = execucao.catch(() => {});
    return execucao;
  };
}
