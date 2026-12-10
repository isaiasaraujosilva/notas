import { describe, expect, test } from "bun:test";
import { JSDOM } from "jsdom";
import { criarConversorMarkdown } from "./previsualizacao.ts";

// jsdom no lugar do navegador. O happy-dom não serve: com ele o DOMPurify
// tira a imagem e deixa o <script>.
const converter = criarConversorMarkdown(new JSDOM("").window as unknown as Window);

// ---------------------------------------------------------------------------
// A pré-visualização entende o Markdown do GitHub (tabela, tarefa, tachado) e
// nunca executa nada que venha dentro da nota: script, atributo on*, link
// javascript: e iframe somem. Links abrem fora da janela do Notas.
// ---------------------------------------------------------------------------

describe("criarConversorMarkdown", () => {
  test("converte título, ênfase, lista e código", () => {
    const html = converter("# Pauta\n\n**forte** e _leve_\n\n- um\n- dois\n\n`código`");
    expect(html).toContain("<h1>Pauta</h1>");
    expect(html).toContain("<strong>forte</strong>");
    expect(html).toContain("<em>leve</em>");
    expect(html).toContain("<li>dois</li>");
    expect(html).toContain("<code>código</code>");
  });

  test("entende tabela, tarefa e tachado do GitHub", () => {
    const html = converter("| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] feito\n\n~~velho~~");
    expect(html).toContain("<table>");
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("<del>velho</del>");
  });

  test("remove <style> e style=, que mudariam o CSS do app inteiro", () => {
    const html = converter('a\n\n<style>*{display:none}</style>\n\n<p style="position:fixed;inset:0">tela cheia</p>');
    expect(html).not.toContain("<style");
    expect(html).not.toContain("display:none");
    expect(html).not.toContain("style=");
    expect(html).toContain("tela cheia");
  });

  test("remove script, on*, javascript: e iframe", () => {
    const html = converter(
      '<script>alert(1)</script><img src="x.png" onerror="alert(2)"><a href="javascript:alert(3)">x</a><iframe src="https://exemplo.org"></iframe>',
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("<iframe");
  });

  test("links abrem em outra janela, sem passar a origem", () => {
    const html = converter("[site](https://exemplo.org)");
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});

// ---------------------------------------------------------------------------
// Se o purificador não funcionar no ambiente (o DOMPurify devolve o texto
// intacto quando não tem DOM), a pré-visualização não arrisca: mostra o
// Markdown como texto puro, com todo HTML escapado.
// ---------------------------------------------------------------------------

describe("sem purificador confiável", () => {
  test("mostra o Markdown escapado em vez de HTML", () => {
    const semDom = criarConversorMarkdown({} as Window);
    const html = semDom('# Título <img src="x" onerror="alert(1)">');
    expect(html).toBe('<pre class="texto-puro"># Título &lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt;</pre>');
  });
});
