// Markdown → HTML seguro para a pré-visualização. O HTML que o marked gera
// passa pelo DOMPurify: uma nota com <script> ou onerror= colado de algum
// lugar não roda nada na página, que tem acesso à API das notas. Estilo também
// sai (<style> e style=): a página aceita CSS inline, e uma nota com
// <style>*{display:none}</style> esconderia o app inteiro.

import createDOMPurify from "dompurify";
import { Marked } from "marked";

export type ConversorMarkdown = (markdown: string) => string;

type Purificador = ReturnType<typeof createDOMPurify>;

// Sem atributo on*: o Chrome registra violação de CSP só de analisar um, mesmo
// no documento inerte do DOMParser, e a amostra roda a cada abertura.
const AMOSTRA_PERIGOSA = '<script>alert(1)</script><a href="javascript:alert(2)">x</a>';

/**
 * O DOMPurify devolve o texto intacto quando o ambiente não o suporta, e há
 * DOMs incompletos em que ele "limpa" errado. Antes de confiar, ele precisa
 * limpar uma amostra perigosa.
 */
function purificadorConfiavel(purificador: Purificador): boolean {
  if (!purificador.isSupported) {
    return false;
  }
  return !/<script|javascript:/i.test(purificador.sanitize(AMOSTRA_PERIGOSA));
}

function escaparHtml(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Cria o conversor para uma janela (a do navegador, ou a do jsdom nos testes).
 * Links abrem fora do Notas, para a janela do app não navegar para longe das
 * notas. Sem um purificador confiável, mostra o Markdown como texto puro.
 */
export function criarConversorMarkdown(janela: Window): ConversorMarkdown {
  const purificador = createDOMPurify(janela as unknown as Parameters<typeof createDOMPurify>[0]);
  if (!purificadorConfiavel(purificador)) {
    return (markdown) => `<pre class="texto-puro">${escaparHtml(markdown)}</pre>`;
  }
  purificador.addHook("afterSanitizeAttributes", (no) => {
    if (no.tagName === "A" && no.getAttribute("href")) {
      no.setAttribute("target", "_blank");
      no.setAttribute("rel", "noopener noreferrer");
    }
  });
  const marcador = new Marked({ gfm: true, breaks: false, async: false });
  const configuracao = { FORBID_TAGS: ["style"], FORBID_ATTR: ["style"] };
  return (markdown) => purificador.sanitize(marcador.parse(markdown) as string, configuracao);
}
