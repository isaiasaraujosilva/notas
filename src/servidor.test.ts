import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "bun";
import { POLITICA_DE_CONTEUDO } from "./http/pagina.ts";
import { iniciarServidor } from "./servidor.ts";
import type { SituacaoGravada } from "./sincronizacao/situacao.ts";
import type { CadernoResumo, CorpoErro, Nota, NotaResumo, NotaSalva, SituacaoSincronizacao } from "./tipos.ts";

let raiz: string;
let servidor: Server<undefined>;
let avisosDeMudanca: number;
let pedidosDeSincronizacao: number;
let situacaoGravada: SituacaoGravada;

beforeEach(async () => {
  raiz = await mkdtemp(join(tmpdir(), "notas-servidor-"));
  await writeFile(join(raiz, ".notas"), "");
  avisosDeMudanca = 0;
  pedidosDeSincronizacao = 0;
  situacaoGravada = { estado: "ok", quando: "2026-12-10T14:32:05-03:00", mensagem: null };
  servidor = iniciarServidor({
    raiz,
    porta: 0,
    arquivosDaPagina: new Map([
      ["/index.html", new Blob(["<!doctype html><title>Notas</title>"], { type: "text/html;charset=utf-8" })],
      ["/chunk-abc.js", new Blob(["console.log(1)"], { type: "text/javascript;charset=utf-8" })],
    ]),
    agendador: {
      avisarMudanca: () => {
        avisosDeMudanca++;
      },
      sincronizarAgora: async () => {
        pedidosDeSincronizacao++;
      },
      estaRodando: () => false,
    },
    lerSituacao: async () => situacaoGravada,
    agora: () => new Date(2026, 11, 10, 14, 32, 5),
  });
});

afterEach(async () => {
  await servidor.stop(true);
  await rm(raiz, { recursive: true, force: true });
});

/** Endereço do servidor de teste. */
function endereco(caminho: string): string {
  return `http://127.0.0.1:${servidor.port}${caminho}`;
}

/** Caminho da API com caderno e título codificados como a página faz. */
function caminhoDaNota(caderno: string, titulo?: string): string {
  const base = `/api/cadernos/${encodeURIComponent(caderno)}/notas`;
  return titulo === undefined ? base : `${base}/${encodeURIComponent(titulo)}`;
}

/** Requisição como a página do Notas manda: com o cabeçalho X-Notas. */
async function daPagina(metodo: string, caminho: string, corpo?: unknown): Promise<Response> {
  return fetch(endereco(caminho), {
    method: metodo,
    headers: { "X-Notas": "1", "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
}

/** Corpo JSON tipado de uma resposta. */
async function jsonDe<Tipo>(resposta: Response): Promise<Tipo> {
  return (await resposta.json()) as Tipo;
}

// ---------------------------------------------------------------------------
// Qualquer site aberto no navegador alcança 127.0.0.1. Só a página do Notas
// pode usar a API: requisição com Host de outro domínio (DNS rebinding), sem o
// cabeçalho X-Notas (que outro site não consegue mandar sem um preflight que o
// servidor nunca aprova) ou com Origin de outro site é recusada com 403.
// ---------------------------------------------------------------------------

describe("proteções contra outros sites", () => {
  test("API sem o cabeçalho X-Notas é recusada", async () => {
    const resposta = await fetch(endereco("/api/cadernos"));
    expect(resposta.status).toBe(403);
  });

  test("Host de outro domínio é recusado, inclusive na página", async () => {
    for (const caminho of ["/api/cadernos", "/"]) {
      const resposta = await fetch(endereco(caminho), {
        headers: { Host: `malicioso.example:${servidor.port}`, "X-Notas": "1" },
      });
      expect(resposta.status).toBe(403);
    }
  });

  test("Origin de outro site é recusada mesmo com o cabeçalho", async () => {
    const resposta = await fetch(endereco("/api/cadernos"), {
      method: "POST",
      headers: { "X-Notas": "1", Origin: "https://malicioso.example", "Content-Type": "application/json" },
      body: JSON.stringify({ nome: "Invasão" }),
    });
    expect(resposta.status).toBe(403);
    expect(existsSync(join(raiz, "Invasão"))).toBe(false);
  });

  test("Origin do próprio servidor, por localhost ou 127.0.0.1, passa", async () => {
    for (const origem of [`http://127.0.0.1:${servidor.port}`, `http://localhost:${servidor.port}`]) {
      const resposta = await fetch(endereco("/api/cadernos"), { headers: { "X-Notas": "1", Origin: origem } });
      expect(resposta.status).toBe(200);
    }
  });

  test("a página sai com CSP e nosniff", async () => {
    const resposta = await fetch(endereco("/"));
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("content-security-policy")).toBe(POLITICA_DE_CONTEUDO);
    expect(resposta.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await resposta.text()).toContain("<title>Notas</title>");
  });

  test("chunk com hash fica em cache; caminho desconhecido é 404", async () => {
    const chunk = await fetch(endereco("/chunk-abc.js"));
    expect(chunk.headers.get("cache-control")).toContain("immutable");
    expect((await fetch(endereco("/nao-existe.js"))).status).toBe(404);
    expect((await daPagina("GET", "/api/nao-existe")).status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// O ciclo de uso completo pela API, com nomes que exigem codificação na URL
// (espaço, acento, %, &, #). Toda alteração bem-sucedida avisa a
// sincronização; leitura e falha não avisam.
// ---------------------------------------------------------------------------

describe("cadernos e notas pela API", () => {
  const CADERNO = "Ação & Reação #1";
  const TITULO = "50% pronto & #2";

  test("ciclo completo: criar, listar, salvar, renomear e excluir", async () => {
    expect((await daPagina("POST", "/api/cadernos", { nome: CADERNO })).status).toBe(201);
    expect(await jsonDe<CadernoResumo[]>(await daPagina("GET", "/api/cadernos"))).toEqual([
      { nome: CADERNO, quantidadeNotas: 0 },
    ]);

    const criada = await jsonDe<Nota>(await daPagina("POST", caminhoDaNota(CADERNO), { titulo: TITULO }));
    expect(criada.titulo).toBe(TITULO);

    const salvar = await daPagina("PUT", caminhoDaNota(CADERNO, TITULO), {
      conteudo: "# Feito\n\nquase",
      versao: criada.versao,
    });
    expect(salvar.status).toBe(200);
    const salva = await jsonDe<NotaSalva>(salvar);
    expect(await readFile(join(raiz, CADERNO, `${TITULO}.md`), "utf8")).toBe("# Feito\n\nquase");

    const lista = await jsonDe<NotaResumo[]>(await daPagina("GET", caminhoDaNota(CADERNO)));
    expect(lista).toEqual([{ titulo: TITULO, modificadaEm: salva.modificadaEm, resumo: "Feito quase" }]);

    const renomear = await daPagina("PATCH", caminhoDaNota(CADERNO, TITULO), { titulo: "Pronto" });
    expect((await jsonDe<Nota>(renomear)).titulo).toBe("Pronto");

    const lida = await jsonDe<Nota>(await daPagina("GET", caminhoDaNota(CADERNO, "Pronto")));
    expect(lida.conteudo).toBe("# Feito\n\nquase");

    expect((await daPagina("DELETE", caminhoDaNota(CADERNO, "Pronto"))).status).toBe(204);
    expect((await daPagina("PATCH", `/api/cadernos/${encodeURIComponent(CADERNO)}`, { nome: "Outro" })).status).toBe(
      200,
    );
    expect((await daPagina("DELETE", "/api/cadernos/Outro")).status).toBe(204);
    expect(await jsonDe<CadernoResumo[]>(await daPagina("GET", "/api/cadernos"))).toEqual([]);

    // criar caderno, criar nota, salvar, renomear nota, excluir nota,
    // renomear caderno, excluir caderno
    expect(avisosDeMudanca).toBe(7);
  });

  test("conflito de versão devolve 409 com a versão atual", async () => {
    await daPagina("POST", "/api/cadernos", { nome: CADERNO });
    const criada = await jsonDe<Nota>(await daPagina("POST", caminhoDaNota(CADERNO), {}));
    await writeFile(join(raiz, CADERNO, `${criada.titulo}.md`), "mudou por fora");

    const resposta = await daPagina("PUT", caminhoDaNota(CADERNO, criada.titulo), {
      conteudo: "da tela",
      versao: criada.versao,
    });

    expect(resposta.status).toBe(409);
    const corpo = await jsonDe<CorpoErro>(resposta);
    expect(corpo.codigo).toBe("conflito-versao");
    expect(corpo.versaoAtual).toBeString();
  });

  test("erros viram status e mensagem, e não avisam a sincronização", async () => {
    const nomeInvalido = await daPagina("POST", "/api/cadernos", { nome: "a/b" });
    expect(nomeInvalido.status).toBe(400);
    expect((await jsonDe<CorpoErro>(nomeInvalido)).erro).toContain("caracteres");

    expect((await daPagina("POST", "/api/cadernos", {})).status).toBe(400);
    expect((await daPagina("POST", "/api/cadernos", "texto solto")).status).toBe(400);
    expect((await daPagina("GET", caminhoDaNota("Nenhum"))).status).toBe(404);
    expect((await daPagina("GET", caminhoDaNota("..", "..%2F.notas"))).status).toBe(404);

    await daPagina("POST", "/api/cadernos", { nome: CADERNO });
    expect((await daPagina("POST", "/api/cadernos", { nome: CADERNO })).status).toBe(409);
    expect(avisosDeMudanca).toBe(1);
  });

  test("gravações simultâneas com a mesma versão: só a primeira passa, as outras são conflito", async () => {
    await daPagina("POST", "/api/cadernos", { nome: CADERNO });
    const criada = await jsonDe<Nota>(await daPagina("POST", caminhoDaNota(CADERNO), {}));

    const respostas = await Promise.all(
      ["texto A", "texto B", "texto C"].map((conteudo) =>
        daPagina("PUT", caminhoDaNota(CADERNO, criada.titulo), { conteudo, versao: criada.versao }),
      ),
    );

    expect(respostas.map((resposta) => resposta.status).sort()).toEqual([200, 409, 409]);
  });

  test("clique duplo em nova nota cria duas notas, sem erro de nome repetido", async () => {
    await daPagina("POST", "/api/cadernos", { nome: CADERNO });

    const respostas = await Promise.all([
      daPagina("POST", caminhoDaNota(CADERNO), {}),
      daPagina("POST", caminhoDaNota(CADERNO), {}),
    ]);

    expect(respostas.map((resposta) => resposta.status)).toEqual([201, 201]);
    const titulos = await Promise.all(respostas.map(async (resposta) => (await jsonDe<Nota>(resposta)).titulo));
    expect(titulos.sort()).toEqual(["Sem título", "Sem título 2"]);
  });

  test("corpo JSON malformado é 400", async () => {
    const resposta = await fetch(endereco("/api/cadernos"), {
      method: "POST",
      headers: { "X-Notas": "1", "Content-Type": "application/json" },
      body: "{quebrado",
    });
    expect(resposta.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// A barra do Drive lê a situação gravada pelo script e se há cópia rodando.
// "Sincronizar agora" responde na hora (202) e não espera o Drive.
// ---------------------------------------------------------------------------

describe("sincronização pela API", () => {
  test("GET devolve a situação gravada e se está rodando", async () => {
    const situacao = await jsonDe<SituacaoSincronizacao>(await daPagina("GET", "/api/sincronizacao"));
    expect(situacao).toEqual({ ...situacaoGravada, rodando: false });
    expect(pedidosDeSincronizacao).toBe(0);
  });

  test("POST pede a cópia e responde 202", async () => {
    const resposta = await daPagina("POST", "/api/sincronizacao");
    expect(resposta.status).toBe(202);
    expect(pedidosDeSincronizacao).toBe(1);
  });
});
