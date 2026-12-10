// Um servidor em 127.0.0.1 é alcançável por qualquer página aberta no
// navegador. Estas regras garantem que só a própria página do Notas leia ou
// altere as notas.

/**
 * Motivo para recusar a requisição, ou null se ela pode seguir.
 *
 * - Host: só "127.0.0.1:<porta>" ou "localhost:<porta>". Um site que aponte o
 *   próprio domínio para 127.0.0.1 (DNS rebinding) manda o domínio dele no
 *   Host e é recusado.
 * - API: exige o cabeçalho X-Notas. Outro site só consegue mandar cabeçalho
 *   próprio depois de um preflight de CORS, que este servidor nunca aprova.
 * - API: se vier Origin, tem de ser o próprio servidor.
 */
export function motivoDeRecusa(requisicao: Request, porta: number): string | null {
  const enderecosPermitidos = [`127.0.0.1:${porta}`, `localhost:${porta}`];
  const host = requisicao.headers.get("host");
  if (host === null || !enderecosPermitidos.includes(host)) {
    return "Endereço não permitido.";
  }
  if (!new URL(requisicao.url).pathname.startsWith("/api/")) {
    return null;
  }
  if (requisicao.headers.get("x-notas") !== "1") {
    return "Requisição sem o cabeçalho do Notas.";
  }
  const origem = requisicao.headers.get("origin");
  if (origem !== null && !enderecosPermitidos.some((endereco) => origem === `http://${endereco}`)) {
    return "Origem não permitida.";
  }
  return null;
}
