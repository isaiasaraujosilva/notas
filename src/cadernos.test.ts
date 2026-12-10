import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criarCaderno, excluirCaderno, listarCadernos, renomearCaderno } from "./cadernos.ts";
import { ErroNotas } from "./erros.ts";

let raiz: string;

beforeEach(async () => {
  raiz = await mkdtemp(join(tmpdir(), "notas-cadernos-"));
});

afterEach(async () => {
  await rm(raiz, { recursive: true, force: true });
});

/** Código do ErroNotas lançado pela operação. */
async function codigoDoErro(operacao: Promise<unknown>): Promise<string> {
  try {
    await operacao;
  } catch (erro) {
    if (erro instanceof ErroNotas) {
      return erro.codigo;
    }
    throw erro;
  }
  throw new Error("a operação deveria ter falhado");
}

// ---------------------------------------------------------------------------
// Caderno é uma subpasta direta da pasta das notas. A lista mostra só pastas
// com nome visível (a lixeira e outras ocultas ficam de fora), em ordem
// alfabética que entende número ("Aula 2" antes de "Aula 10") e com a contagem
// apenas dos arquivos .md.
// ---------------------------------------------------------------------------

describe("listarCadernos", () => {
  test("lista pastas visíveis em ordem alfabética numérica, contando só .md", async () => {
    await mkdir(join(raiz, "Aula 10"));
    await mkdir(join(raiz, "Aula 2"));
    await mkdir(join(raiz, "ação"));
    await writeFile(join(raiz, "Aula 2", "Primeira.md"), "x");
    await writeFile(join(raiz, "Aula 2", "foto.png"), "x");
    await writeFile(join(raiz, "Aula 2", ".oculta.md"), "x");
    await mkdir(join(raiz, "Aula 2", "subpasta.md"));

    expect(await listarCadernos(raiz)).toEqual([
      { nome: "ação", quantidadeNotas: 0 },
      { nome: "Aula 2", quantidadeNotas: 1 },
      { nome: "Aula 10", quantidadeNotas: 0 },
    ]);
  });

  test("ignora pastas ocultas e arquivos soltos na raiz", async () => {
    await mkdir(join(raiz, ".lixeira"));
    await writeFile(join(raiz, ".notas"), "");
    await writeFile(join(raiz, "solta.md"), "x");

    expect(await listarCadernos(raiz)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Criar e renomear recusam nome que já existe na raiz sem olhar a caixa:
// "trabalho" ao lado de "Trabalho" viraria uma pasta só ao baixar o Drive no
// Windows. Renomear o próprio caderno trocando só a caixa é permitido.
// ---------------------------------------------------------------------------

describe("criarCaderno", () => {
  test("cria a pasta com o nome limpo", async () => {
    expect(await criarCaderno(raiz, "  Trabalho ")).toEqual({ nome: "Trabalho", quantidadeNotas: 0 });
    expect(existsSync(join(raiz, "Trabalho"))).toBe(true);
  });

  test("recusa nome repetido, inclusive com outra caixa", async () => {
    await criarCaderno(raiz, "Trabalho");
    expect(await codigoDoErro(criarCaderno(raiz, "Trabalho"))).toBe("ja-existe");
    expect(await codigoDoErro(criarCaderno(raiz, "TRABALHO"))).toBe("ja-existe");
  });

  test("recusa nome inválido", async () => {
    expect(await codigoDoErro(criarCaderno(raiz, "../fora"))).toBe("nome-invalido");
    expect(await codigoDoErro(criarCaderno(raiz, ".lixeira"))).toBe("nome-invalido");
  });
});

describe("renomearCaderno", () => {
  test("renomeia a pasta e as notas vão junto", async () => {
    await mkdir(join(raiz, "Antigo"));
    await writeFile(join(raiz, "Antigo", "Nota.md"), "conteúdo");

    expect(await renomearCaderno(raiz, "Antigo", "Novo")).toEqual({ nome: "Novo", quantidadeNotas: 1 });
    expect(existsSync(join(raiz, "Novo", "Nota.md"))).toBe(true);
    expect(existsSync(join(raiz, "Antigo"))).toBe(false);
  });

  test("permite trocar só a caixa do próprio nome", async () => {
    await mkdir(join(raiz, "trabalho"));
    expect((await renomearCaderno(raiz, "trabalho", "Trabalho")).nome).toBe("Trabalho");
    expect(await readdir(raiz)).toEqual(["Trabalho"]);
  });

  test("recusa nome de outro caderno e caderno inexistente", async () => {
    await mkdir(join(raiz, "Um"));
    await mkdir(join(raiz, "Dois"));
    expect(await codigoDoErro(renomearCaderno(raiz, "Um", "dois"))).toBe("ja-existe");
    expect(await codigoDoErro(renomearCaderno(raiz, "Três", "Quatro"))).toBe("nao-encontrado");
  });
});

// ---------------------------------------------------------------------------
// Excluir caderno não apaga nada: a pasta inteira vai para
// .lixeira/<data-hora>/<caderno>, de onde pode ser devolvida à mão.
// ---------------------------------------------------------------------------

describe("excluirCaderno", () => {
  test("move a pasta com as notas para a lixeira", async () => {
    await mkdir(join(raiz, "Velho"));
    await writeFile(join(raiz, "Velho", "Nota.md"), "guardada");

    await excluirCaderno(raiz, "Velho", new Date(2026, 11, 10, 14, 32, 5));

    expect(existsSync(join(raiz, "Velho"))).toBe(false);
    expect(existsSync(join(raiz, ".lixeira", "2026-12-10_14-32-05", "Velho", "Nota.md"))).toBe(true);
  });

  test("recusa caderno inexistente e nome que tenta sair da raiz", async () => {
    expect(await codigoDoErro(excluirCaderno(raiz, "Nenhum", new Date()))).toBe("nao-encontrado");
    expect(await codigoDoErro(excluirCaderno(raiz, "..", new Date()))).toBe("nao-encontrado");
    expect(await codigoDoErro(excluirCaderno(raiz, ".lixeira", new Date()))).toBe("nao-encontrado");
  });
});
