/**
 * Versão de uma nota: hash do conteúdo. Muda sempre que o texto muda, mesmo
 * que duas gravações caiam no mesmo milissegundo (o que a data de modificação
 * não garantiria).
 */
export function versaoDoConteudo(conteudo: string): string {
  return Bun.hash(conteudo).toString(36);
}
