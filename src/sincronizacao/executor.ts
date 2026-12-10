// Roda scripts/sincronizar.sh. O próprio script grava o resultado para a tela;
// aqui só se transforma uma saída com falha em erro para o log do serviço.

/** O script sai com 3 quando o Drive ainda não foi conectado: não é falha. */
export const SAIDA_NAO_CONFIGURADO = 3;

export function criarExecutorDoScript(caminhoScript: string): () => Promise<void> {
  return async () => {
    const processo = Bun.spawn([caminhoScript], { stdout: "ignore", stderr: "pipe" });
    const [codigoSaida, erros] = await Promise.all([processo.exited, new Response(processo.stderr).text()]);
    if (codigoSaida !== 0 && codigoSaida !== SAIDA_NAO_CONFIGURADO) {
      throw new Error(`sincronizar.sh saiu com ${codigoSaida}: ${erros.trim().slice(-500)}`);
    }
  };
}
