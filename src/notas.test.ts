import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ErroNotas } from "./erros.ts";
import { criarNota, excluirNota, lerNota, listarNotas, renomearNota, salvarNota } from "./notas.ts";
import { versaoDoConteudo } from "./versao.ts";

const CADERNO = "Trabalho";
let raiz: string;

beforeEach(async () => {
  raiz = await mkdtemp(join(tmpdir(), "notas-notas-"));
  await mkdir(join(raiz, CADERNO));
});

afterEach(async () => {
  await rm(raiz, { recursive: true, force: true });
});

/** Uma nota escrita direto no disco, como se viesse de outro editor. */
async function notaNoDisco(titulo: string, conteudo: string, modificadaEm?: Date): Promise<void> {
  const caminho = join(raiz, CADERNO, `${titulo}.md`);
  await writeFile(caminho, conteudo);
  if (modificadaEm) {
    await utimes(caminho, modificadaEm, modificadaEm);
  }
}

/** O ErroNotas que a operação lança. */
async function erroDa(operacao: Promise<unknown>): Promise<ErroNotas> {
  try {
    await operacao;
  } catch (erro) {
    if (erro instanceof ErroNotas) {
      return erro;
    }
    throw erro;
  }
  throw new Error("a operação deveria ter falhado");
}

// ---------------------------------------------------------------------------
// Nota é um arquivo .md dentro do caderno; o título é o nome do arquivo. A
// lista vem da mais recente para a mais antiga, com o começo do texto sem
// marcação, e ignora o que não é nota (outros arquivos, ocultos, subpastas).
// ---------------------------------------------------------------------------

describe("listarNotas", () => {
  test("ordena da mais recente para a mais antiga, com resumo", async () => {
    await notaNoDisco("Antiga", "# Antiga\nTexto **velho**", new Date("2026-01-01T10:00:00Z"));
    await notaNoDisco("Nova", "Texto novo", new Date("2026-12-01T10:00:00Z"));

    expect(await listarNotas(raiz, CADERNO)).toEqual([
      { titulo: "Nova", modificadaEm: "2026-12-01T10:00:00.000Z", resumo: "Texto novo" },
      { titulo: "Antiga", modificadaEm: "2026-01-01T10:00:00.000Z", resumo: "Antiga Texto velho" },
    ]);
  });

  test("ignora arquivo que não é .md, arquivo oculto e subpasta", async () => {
    await notaNoDisco("Válida", "ok");
    await writeFile(join(raiz, CADERNO, "foto.png"), "x");
    await writeFile(join(raiz, CADERNO, ".Válida.md.abc.tmp"), "x");
    await writeFile(join(raiz, CADERNO, ".oculta.md"), "x");
    await mkdir(join(raiz, CADERNO, "pasta.md"));

    expect((await listarNotas(raiz, CADERNO)).map((nota) => nota.titulo)).toEqual(["Válida"]);
  });

  test("caderno inexistente é nao-encontrado", async () => {
    expect((await erroDa(listarNotas(raiz, "Outro"))).codigo).toBe("nao-encontrado");
  });
});

// ---------------------------------------------------------------------------
// Nota nova nasce vazia. Sem título, recebe "Sem título" ou o primeiro número
// livre; com título, recusa o que já existe no caderno, sem olhar a caixa.
// ---------------------------------------------------------------------------

describe("criarNota", () => {
  test("sem título nasce Sem título, depois Sem título 2", async () => {
    const primeira = await criarNota(raiz, CADERNO);
    const segunda = await criarNota(raiz, CADERNO);

    expect(primeira.titulo).toBe("Sem título");
    expect(segunda.titulo).toBe("Sem título 2");
    expect(primeira.conteudo).toBe("");
    expect(primeira.versao).toBe(versaoDoConteudo(""));
    expect(await readFile(join(raiz, CADERNO, "Sem título 2.md"), "utf8")).toBe("");
  });

  test("com título usa o título limpo e recusa repetido", async () => {
    expect((await criarNota(raiz, CADERNO, " Ideias ")).titulo).toBe("Ideias");
    expect((await erroDa(criarNota(raiz, CADERNO, "ideias"))).codigo).toBe("ja-existe");
    expect((await erroDa(criarNota(raiz, CADERNO, "a/b"))).codigo).toBe("nome-invalido");
  });
});

describe("lerNota", () => {
  test("devolve conteúdo, versão e data", async () => {
    await notaNoDisco("Pauta", "- item", new Date("2026-12-10T12:00:00Z"));

    expect(await lerNota(raiz, CADERNO, "Pauta")).toEqual({
      caderno: CADERNO,
      titulo: "Pauta",
      conteudo: "- item",
      versao: versaoDoConteudo("- item"),
      modificadaEm: "2026-12-10T12:00:00.000Z",
    });
  });

  test("nota inexistente e título que tenta sair do caderno são nao-encontrado", async () => {
    expect((await erroDa(lerNota(raiz, CADERNO, "Nenhuma"))).codigo).toBe("nao-encontrado");
    expect((await erroDa(lerNota(raiz, CADERNO, "../../etc/passwd"))).codigo).toBe("nao-encontrado");
  });
});

// ---------------------------------------------------------------------------
// Salvar só grava se o disco ainda tiver a versão que a tela leu. Se a nota
// mudou por fora (outro editor, outra janela), devolve conflito com a versão
// atual e não toca no arquivo: a tela decide entre recarregar e sobrescrever.
// Se o arquivo sumiu com a nota aberta, ele é recriado com o texto da tela.
// ---------------------------------------------------------------------------

describe("salvarNota", () => {
  test("grava e devolve a nova versão", async () => {
    await notaNoDisco("Pauta", "antes");

    const salva = await salvarNota(raiz, CADERNO, "Pauta", "depois", versaoDoConteudo("antes"));

    expect(salva.versao).toBe(versaoDoConteudo("depois"));
    expect(await readFile(join(raiz, CADERNO, "Pauta.md"), "utf8")).toBe("depois");
  });

  test("não deixa temporário para trás", async () => {
    await notaNoDisco("Pauta", "antes");
    await salvarNota(raiz, CADERNO, "Pauta", "depois", versaoDoConteudo("antes"));
    expect(await readdir(join(raiz, CADERNO))).toEqual(["Pauta.md"]);
  });

  test("versão desatualizada é conflito e o arquivo fica como estava", async () => {
    await notaNoDisco("Pauta", "mudou por fora");

    const erro = await erroDa(salvarNota(raiz, CADERNO, "Pauta", "da tela", versaoDoConteudo("lido antes")));

    expect(erro.codigo).toBe("conflito-versao");
    expect(erro.versaoAtual).toBe(versaoDoConteudo("mudou por fora"));
    expect(await readFile(join(raiz, CADERNO, "Pauta.md"), "utf8")).toBe("mudou por fora");
  });

  test("sobrescrever com a versão atual do conflito funciona", async () => {
    await notaNoDisco("Pauta", "mudou por fora");
    await salvarNota(raiz, CADERNO, "Pauta", "da tela", versaoDoConteudo("mudou por fora"));
    expect(await readFile(join(raiz, CADERNO, "Pauta.md"), "utf8")).toBe("da tela");
  });

  test("arquivo apagado por fora é recriado com o texto da tela", async () => {
    await salvarNota(raiz, CADERNO, "Sumiu", "texto salvo", versaoDoConteudo("qualquer"));
    expect(await readFile(join(raiz, CADERNO, "Sumiu.md"), "utf8")).toBe("texto salvo");
  });

  test("caderno inexistente é nao-encontrado", async () => {
    expect((await erroDa(salvarNota(raiz, "Outro", "Pauta", "x", "y"))).codigo).toBe("nao-encontrado");
  });

  test("nota criada fora do programa com nome perto do limite de 255 bytes salva", async () => {
    const tituloLongo = "a".repeat(250);
    await notaNoDisco(tituloLongo, "antes");

    await salvarNota(raiz, CADERNO, tituloLongo, "depois", versaoDoConteudo("antes"));

    expect(await readFile(join(raiz, CADERNO, `${tituloLongo}.md`), "utf8")).toBe("depois");
  });
});

// ---------------------------------------------------------------------------
// Renomear troca o nome do arquivo e mantém o conteúdo. Recusa título de outra
// nota do caderno (sem olhar a caixa), mas deixa a própria nota trocar só a
// caixa das letras.
// ---------------------------------------------------------------------------

describe("renomearNota", () => {
  test("renomeia o arquivo mantendo o conteúdo", async () => {
    await notaNoDisco("Rascunho", "texto");

    const renomeada = await renomearNota(raiz, CADERNO, "Rascunho", "Final");

    expect(renomeada.titulo).toBe("Final");
    expect(renomeada.conteudo).toBe("texto");
    expect(await readdir(join(raiz, CADERNO))).toEqual(["Final.md"]);
  });

  test("permite trocar só a caixa", async () => {
    await notaNoDisco("final", "texto");
    expect((await renomearNota(raiz, CADERNO, "final", "Final")).titulo).toBe("Final");
    expect(await readdir(join(raiz, CADERNO))).toEqual(["Final.md"]);
  });

  test("recusa título de outra nota e nota inexistente", async () => {
    await notaNoDisco("Um", "1");
    await notaNoDisco("Dois", "2");
    expect((await erroDa(renomearNota(raiz, CADERNO, "Um", "DOIS"))).codigo).toBe("ja-existe");
    expect((await erroDa(renomearNota(raiz, CADERNO, "Três", "Quatro"))).codigo).toBe("nao-encontrado");
  });
});

// ---------------------------------------------------------------------------
// Excluir nota move o arquivo para .lixeira/<data-hora>/<caderno>/<nota>.md.
// Duas exclusões no mesmo segundo não se sobrepõem: a segunda ganha "-2".
// ---------------------------------------------------------------------------

describe("excluirNota", () => {
  const momento = new Date(2026, 11, 10, 9, 5, 7);

  test("move para a lixeira com caderno e nome originais", async () => {
    await notaNoDisco("Velha", "guardada");

    await excluirNota(raiz, CADERNO, "Velha", momento);

    expect(existsSync(join(raiz, CADERNO, "Velha.md"))).toBe(false);
    const destino = join(raiz, ".lixeira", "2026-12-10_09-05-07", CADERNO, "Velha.md");
    expect(await readFile(destino, "utf8")).toBe("guardada");
  });

  test("segunda exclusão do mesmo nome no mesmo segundo vai para o carimbo -2", async () => {
    await notaNoDisco("Repetida", "primeira");
    await excluirNota(raiz, CADERNO, "Repetida", momento);
    await notaNoDisco("Repetida", "segunda");
    await excluirNota(raiz, CADERNO, "Repetida", momento);

    const segunda = join(raiz, ".lixeira", "2026-12-10_09-05-07-2", CADERNO, "Repetida.md");
    expect(await readFile(segunda, "utf8")).toBe("segunda");
  });

  test("nota inexistente é nao-encontrado", async () => {
    expect((await erroDa(excluirNota(raiz, CADERNO, "Nenhuma", momento))).codigo).toBe("nao-encontrado");
  });
});
