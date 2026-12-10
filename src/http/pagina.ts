// A página (HTML, JS e CSS) é compilada em memória quando o servidor sobe e
// servida daqui, com cabeçalhos de segurança.

/** Caminho servido ("/index.html", "/chunk-abc.js") → conteúdo com tipo. */
export type ArquivosDaPagina = ReadonlyMap<string, Blob>;

/**
 * O CodeMirror injeta estilos em <style>, daí o 'unsafe-inline' só em
 * style-src. Imagens externas (https:) são permitidas para que uma nota com
 * ![](https://…) mostre a imagem na pré-visualização.
 */
export const POLITICA_DE_CONTEUDO = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/** Compila a página a partir do HTML de entrada. */
export async function compilarPagina(entrada: string): Promise<ArquivosDaPagina> {
  const resultado = await Bun.build({ entrypoints: [entrada], minify: true, target: "browser" });
  if (!resultado.success) {
    throw new AggregateError(resultado.logs, "Falha ao compilar a página");
  }
  return new Map(resultado.outputs.map((saida) => [saida.path.replace(/^\.\//, "/"), saida as Blob]));
}

/** Resposta para um caminho da página, ou null se ele não existe. */
export function servirArquivoDaPagina(arquivos: ArquivosDaPagina, caminho: string): Response | null {
  const caminhoReal = caminho === "/" ? "/index.html" : caminho;
  const arquivo = arquivos.get(caminhoReal);
  if (!arquivo) {
    return null;
  }
  const ehHtml = caminhoReal.endsWith(".html");
  return new Response(arquivo, {
    headers: {
      "Content-Type": arquivo.type,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      // Os chunks têm hash no nome: podem ficar em cache para sempre.
      "Cache-Control": ehHtml ? "no-cache" : "public, max-age=31536000, immutable",
      ...(ehHtml ? { "Content-Security-Policy": POLITICA_DE_CONTEUDO } : {}),
    },
  });
}
