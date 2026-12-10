import { describe, expect, test } from "bun:test";
import { TAMANHO_RESUMO, resumirMarkdown } from "./resumo.ts";

// ---------------------------------------------------------------------------
// A lista de notas mostra o começo do texto como ele seria lido, sem a
// marcação: título sem "#", link e imagem só com o texto, sem código. Cabe numa
// linha e termina em reticências quando corta.
// ---------------------------------------------------------------------------

describe("resumirMarkdown", () => {
  test("tira título, ênfase e quebras de linha", () => {
    expect(resumirMarkdown("# Pauta\n\nFalar do **orçamento** e do _prazo_.")).toBe(
      "Pauta Falar do orçamento e do prazo.",
    );
  });

  test("deixa só o texto de links e imagens", () => {
    expect(resumirMarkdown("Veja [o site](https://exemplo.org) e ![a foto](foto.png)")).toBe(
      "Veja o site e a foto",
    );
  });

  test("tira marcador de lista, de tarefa e de citação", () => {
    expect(resumirMarkdown("- um\n* dois\n1. três\n- [x] feito\n- [ ] falta\n> citado")).toBe(
      "um dois três feito falta citado",
    );
  });

  test("some com bloco de código e código em linha perde as crases", () => {
    expect(resumirMarkdown("Antes\n```ts\nconst segredo = 1;\n```\nDepois `rodar`")).toBe(
      "Antes Depois rodar",
    );
  });

  test("nota vazia vira resumo vazio", () => {
    expect(resumirMarkdown("")).toBe("");
    expect(resumirMarkdown("   \n\n  ")).toBe("");
  });

  test("corta em 120 caracteres com reticências, sem partir emoji", () => {
    const longo = "🚀".repeat(200);
    const resumo = resumirMarkdown(longo);
    expect([...resumo]).toHaveLength(TAMANHO_RESUMO);
    expect(resumo.endsWith("🚀…")).toBe(true);
  });

  test("texto que cabe não ganha reticências", () => {
    const exato = "a".repeat(TAMANHO_RESUMO);
    expect(resumirMarkdown(exato)).toBe(exato);
  });
});
