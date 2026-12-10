// Teste de ponta a ponta: servidor de verdade (com a página compilada), uma
// pasta de notas temporária e o Google Chrome sem janela, clicando e digitando
// como o usuário. Roda com: bun run test:e2e

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "bun";
import { type Browser, type Page, chromium } from "playwright-core";
import { compilarPagina } from "../src/http/pagina.ts";
import { iniciarServidor } from "../src/servidor.ts";

const CHROME = process.env.NOTAS_CHROME ?? "/usr/bin/google-chrome";
const PASTA_CAPTURAS = process.env.NOTAS_CAPTURAS;

let raiz: string;
let servidor: Server<undefined>;
let navegador: Browser;
let pagina: Page;
let avisosDeMudanca = 0;
const errosNoConsole: string[] = [];

beforeAll(async () => {
  raiz = await mkdtemp(join(tmpdir(), "notas-e2e-"));
  await writeFile(join(raiz, ".notas"), "");
  servidor = iniciarServidor({
    raiz,
    porta: 0,
    arquivosDaPagina: await compilarPagina(join(import.meta.dir, "..", "web", "index.html")),
    agendador: {
      avisarMudanca: () => {
        avisosDeMudanca++;
      },
      sincronizarAgora: async () => {},
      estaRodando: () => false,
    },
    lerSituacao: async () => ({
      estado: "nao-configurado",
      quando: "2026-12-10T14:00:00-03:00",
      mensagem: "Google Drive não conectado. Rode scripts/conectar-drive.sh.",
    }),
  });
  navegador = await chromium.launch({ executablePath: CHROME, headless: true });
  pagina = await navegador.newPage({ viewport: { width: 1400, height: 860 } });
  // 404 (a imagem do teste de HTML perigoso) e 409 (os conflitos provocados)
  // são respostas esperadas que o Chrome registra como erro de carga.
  pagina.on("console", (mensagem) => {
    if (mensagem.type() === "error" && !mensagem.text().startsWith("Failed to load resource")) {
      errosNoConsole.push(mensagem.text());
    }
  });
  pagina.on("pageerror", (erro) => errosNoConsole.push(erro.message));
  await pagina.goto(`http://127.0.0.1:${servidor.port}/`);
});

afterAll(async () => {
  await navegador?.close();
  await servidor?.stop(true);
  await rm(raiz, { recursive: true, force: true });
});

/** Conteúdo de uma nota no disco. */
const lerDoDisco = (caderno: string, titulo: string) => readFile(join(raiz, caderno, `${titulo}.md`), "utf8");

/** Espera até a nota no disco ter exatamente este conteúdo. */
async function esperarDisco(caderno: string, titulo: string, esperado: string): Promise<void> {
  const limite = Date.now() + 5000;
  while (Date.now() < limite) {
    if ((await lerDoDisco(caderno, titulo).catch(() => null)) === esperado) {
      return;
    }
    await Bun.sleep(50);
  }
  expect(await lerDoDisco(caderno, titulo).catch(() => "(arquivo não existe)")).toBe(esperado);
}

/** Espera a nota recém-criada abrir com o foco no título. */
async function esperarTituloEmFoco(): Promise<void> {
  await pagina.waitForFunction(() => {
    const ativo = document.activeElement;
    return ativo instanceof HTMLInputElement && ativo.classList.contains("titulo-nota") && ativo.value !== "";
  });
}

/** Troca todo o texto do editor, como se o usuário apagasse e digitasse. */
async function digitarNoEditor(texto: string): Promise<void> {
  await pagina.locator(".cm-content").click();
  await pagina.keyboard.press("Control+A");
  await pagina.keyboard.press("Delete");
  await pagina.keyboard.insertText(texto);
}

/** Preenche o diálogo de nome e confirma. */
async function responderDialogo(texto: string, botao: string): Promise<void> {
  const dialogo = pagina.locator("dialog[open]");
  await dialogo.locator("input").fill(texto);
  await dialogo.getByRole("button", { name: botao }).click();
  await dialogo.waitFor({ state: "detached" });
}

async function capturar(nome: string): Promise<void> {
  if (PASTA_CAPTURAS) {
    await pagina.screenshot({ path: join(PASTA_CAPTURAS, `${nome}.png`) });
  }
}

// ---------------------------------------------------------------------------
// O uso do dia a dia, do zero: criar o primeiro caderno, criar uma nota, dar
// título, escrever em Markdown e ver a pré-visualização. Tudo o que aparece na
// tela tem de estar no disco, como arquivo .md com o título no nome.
// ---------------------------------------------------------------------------

describe("primeiro uso", () => {
  test("começa vazio, com o aviso do Drive não conectado", async () => {
    await pagina.getByText("Nenhum caderno ainda.").waitFor();
    await pagina.getByText("Google Drive não conectado").waitFor();
    await capturar("01-vazio");
  });

  test("cria o primeiro caderno e ele fica selecionado", async () => {
    await pagina.getByRole("button", { name: "Criar o primeiro caderno" }).click();
    await responderDialogo("Trabalho", "Criar");

    await pagina.locator(".coluna-cadernos .item-selecionado", { hasText: "Trabalho" }).waitFor();
    await pagina.getByText("Nenhuma nota neste caderno.").waitFor();
    expect(existsSync(join(raiz, "Trabalho"))).toBe(true);
  });

  test("nota nova nasce Sem título com o título em foco; Enter renomeia", async () => {
    await pagina.getByRole("button", { name: "Nova nota" }).click();
    await esperarTituloEmFoco();
    await expect(pagina.locator(".titulo-nota").inputValue()).resolves.toBe("Sem título");

    await pagina.keyboard.insertText("Reunião de terça");
    await pagina.keyboard.press("Enter");

    await pagina.locator(".coluna-notas .nota-titulo", { hasText: "Reunião de terça" }).waitFor();
    expect(await readdir(join(raiz, "Trabalho"))).toEqual(["Reunião de terça.md"]);
  });

  test("o texto digitado é salvo sozinho e aparece formatado na pré-visualização", async () => {
    const texto = "# Pauta\n\n- orçamento\n- **prazo** final\n\n| a | b |\n|---|---|\n| 1 | 2 |";
    await digitarNoEditor(texto);

    await esperarDisco("Trabalho", "Reunião de terça", texto);
    await pagina.locator(".situacao-salvamento", { hasText: "Salvo" }).waitFor();
    await pagina.locator(".area-previsualizacao h1", { hasText: "Pauta" }).waitFor();
    await pagina.locator(".area-previsualizacao strong", { hasText: "prazo" }).waitFor();
    await pagina.locator(".area-previsualizacao table").waitFor();
    await pagina.locator(".coluna-notas .nota-resumo", { hasText: "Pauta orçamento prazo final" }).waitFor();
    await capturar("02-nota");
  });

  test("HTML perigoso dentro da nota não roda na pré-visualização", async () => {
    await digitarNoEditor('Teste <img src="x" onerror="window.__invadido = true"> <script>window.__invadido = true</script>');
    await esperarDisco("Trabalho", "Reunião de terça", 'Teste <img src="x" onerror="window.__invadido = true"> <script>window.__invadido = true</script>');

    const htmlDaPrevia = await pagina.locator(".area-previsualizacao").innerHTML();
    expect(htmlDaPrevia).not.toContain("onerror");
    expect(htmlDaPrevia).not.toContain("<script");
    expect(await pagina.evaluate(() => (window as { __invadido?: boolean }).__invadido)).toBeUndefined();
    // O DOMPurify analisa o texto num DOMParser antes de limpar, e o Chrome
    // registra a violação de CSP do onerror mesmo ali, onde nada executa. Só
    // neste passo esse aviso é esperado.
    const inesperados = errosNoConsole.filter((erro) => !erro.includes("inline event handler"));
    errosNoConsole.splice(0, errosNoConsole.length, ...inesperados);
  });

  test("Ctrl+S grava na hora", async () => {
    await pagina.locator(".cm-content").click();
    await pagina.keyboard.press("Control+End");
    await pagina.keyboard.insertText("!");
    await pagina.keyboard.press("Control+s");
    await esperarDisco(
      "Trabalho",
      "Reunião de terça",
      'Teste <img src="x" onerror="window.__invadido = true"> <script>window.__invadido = true</script>!',
    );
  });
});

// ---------------------------------------------------------------------------
// Trocar de nota não perde texto: o que estava pendente é gravado antes de a
// outra abrir. E se a nota mudar por fora enquanto está aberta, a tela
// pergunta qual versão fica, em vez de sobrescrever calada.
// ---------------------------------------------------------------------------

describe("várias notas e conflito", () => {
  test("trocar de nota grava a anterior e abre a outra com o texto dela", async () => {
    await digitarNoEditor("primeira nota");
    await pagina.getByRole("button", { name: "Nova nota" }).click();
    await esperarTituloEmFoco();
    await pagina.keyboard.insertText("Ideias");
    await pagina.keyboard.press("Enter");
    await pagina.locator(".coluna-notas .nota-titulo", { hasText: "Ideias" }).waitFor();
    await digitarNoEditor("segunda nota");

    await pagina.locator(".coluna-notas .item-nota", { hasText: "Reunião de terça" }).click();

    await esperarDisco("Trabalho", "Ideias", "segunda nota");
    await esperarDisco("Trabalho", "Reunião de terça", "primeira nota");
    await pagina.locator(".cm-content", { hasText: "primeira nota" }).waitFor();
  });

  test("nota alterada por fora gera a pergunta; manter a minha grava o texto da tela", async () => {
    await writeFile(join(raiz, "Trabalho", "Reunião de terça.md"), "escrito por outro editor");
    await digitarNoEditor("escrito na tela");

    const dialogo = pagina.locator("dialog[open]", { hasText: "A nota mudou fora do Notas" });
    await dialogo.waitFor();
    await capturar("03-conflito");
    // Quem ainda está digitando não escolhe sem querer: o foco vai para o título.
    expect(await pagina.evaluate(() => document.activeElement?.tagName)).toBe("H2");
    await pagina.keyboard.press("Enter");
    await pagina.keyboard.press("Space");
    expect(await dialogo.isVisible()).toBe(true);
    await dialogo.getByRole("button", { name: "Manter a minha" }).click();

    await esperarDisco("Trabalho", "Reunião de terça", "escrito na tela");
    await pagina.locator(".situacao-salvamento", { hasText: "Salvo" }).waitFor();
  });

  test("usar a do disco troca o texto da tela pelo do arquivo", async () => {
    await writeFile(join(raiz, "Trabalho", "Reunião de terça.md"), "versão do disco");
    await digitarNoEditor("versão da tela");

    const dialogo = pagina.locator("dialog[open]", { hasText: "A nota mudou fora do Notas" });
    await dialogo.getByRole("button", { name: "Usar a do disco" }).click();

    await pagina.locator(".cm-content", { hasText: "versão do disco" }).waitFor();
    expect(await lerDoDisco("Trabalho", "Reunião de terça")).toBe("versão do disco");
  });

  test("fechar a janela logo depois de digitar grava na hora; se ela não fechar, não há conflito falso", async () => {
    await digitarNoEditor("última frase antes de fechar");
    // O navegador manda beforeunload ao fechar; aqui só o evento, a página fica.
    await pagina.evaluate(() => window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
    await esperarDisco("Trabalho", "Reunião de terça", "última frase antes de fechar");

    // Passa da espera de 800 ms do salvamento automático, que antes regravava
    // com a versão velha e dava conflito.
    await Bun.sleep(1500);
    expect(await pagina.locator("dialog[open]").count()).toBe(0);
    await pagina.locator(".situacao-salvamento", { hasText: "Salvo" }).waitFor();
  });

  test("título repetido é recusado com aviso e o título volta", async () => {
    const titulo = pagina.locator(".titulo-nota");
    await titulo.fill("ideias");
    await titulo.press("Enter");

    const aviso = pagina.locator("dialog[open]", { hasText: "Já existe uma nota" });
    await aviso.waitFor();
    await aviso.getByRole("button", { name: "Entendi" }).click();
    await pagina.waitForFunction(
      () => (document.querySelector(".titulo-nota") as HTMLInputElement | null)?.value === "Reunião de terça",
    );
    expect((await readdir(join(raiz, "Trabalho"))).sort()).toEqual(["Ideias.md", "Reunião de terça.md"]);
  });
});

// ---------------------------------------------------------------------------
// Renomear o caderno com uma nota aberta continua gravando no lugar certo (a
// pasta nova). Excluir manda para a lixeira oculta, nunca apaga.
// ---------------------------------------------------------------------------

describe("renomear e excluir", () => {
  test("renomear o caderno com a nota aberta continua gravando na pasta nova", async () => {
    await digitarNoEditor("antes de renomear");
    const item = pagina.locator(".coluna-cadernos .item", { hasText: "Trabalho" });
    await item.hover();
    await item.getByRole("button", { name: 'Renomear "Trabalho"' }).click();
    await responderDialogo("Projetos", "Renomear");

    await pagina.locator(".coluna-cadernos .item-selecionado", { hasText: "Projetos" }).waitFor();
    await esperarDisco("Projetos", "Reunião de terça", "antes de renomear");

    await digitarNoEditor("depois de renomear");
    await esperarDisco("Projetos", "Reunião de terça", "depois de renomear");
    expect(existsSync(join(raiz, "Trabalho"))).toBe(false);
  });

  test("excluir a nota manda o arquivo para a lixeira", async () => {
    await pagina.getByRole("button", { name: "Excluir nota" }).click();
    await pagina.locator("dialog[open]").getByRole("button", { name: "Excluir" }).click();

    await pagina.locator(".coluna-notas .nota-titulo", { hasText: "Reunião de terça" }).waitFor({ state: "detached" });
    expect(existsSync(join(raiz, "Projetos", "Reunião de terça.md"))).toBe(false);
    const naLixeira = await readdir(join(raiz, ".lixeira"), { recursive: true });
    expect(naLixeira.some((caminho) => caminho.endsWith("Reunião de terça.md"))).toBe(true);
  });

  test("excluir o caderno manda a pasta para a lixeira e volta ao vazio", async () => {
    const item = pagina.locator(".coluna-cadernos .item", { hasText: "Projetos" });
    await item.hover();
    await item.getByRole("button", { name: 'Excluir "Projetos"' }).click();
    await pagina.locator("dialog[open]").getByRole("button", { name: "Excluir caderno" }).click();

    await pagina.getByText("Nenhum caderno ainda.").waitFor();
    expect(existsSync(join(raiz, "Projetos"))).toBe(false);
  });

  test("cada alteração avisou a sincronização e o console ficou limpo", () => {
    expect(avisosDeMudanca).toBeGreaterThan(10);
    expect(errosNoConsole).toEqual([]);
  });
});
