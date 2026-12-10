// Roda o scripts/sincronizar.sh de verdade, com o rclone instalado, mas com uma
// pasta local no lugar do Google Drive: o rclone trata as duas do mesmo jeito.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = join(import.meta.dir, "sincronizar.sh");
const RCLONE_INSTALADO = Bun.which("rclone") !== null;

let pastaTeste: string;
let notas: string;
let destino: string;
let estado: string;

beforeEach(async () => {
  pastaTeste = await mkdtemp(join(tmpdir(), "notas-sincronizar-"));
  notas = join(pastaTeste, "Notas");
  destino = join(pastaTeste, "Drive");
  estado = join(pastaTeste, "estado");
  await mkdir(join(notas, "Trabalho"), { recursive: true });
  await writeFile(join(notas, ".notas"), "");
});

afterEach(async () => {
  await rm(pastaTeste, { recursive: true, force: true });
});

/** Roda o script isolado do rclone.conf e do notas.env do usuário. */
async function sincronizar(variaveis: Record<string, string> = {}) {
  const processo = Bun.spawn([SCRIPT], {
    env: {
      PATH: process.env.PATH ?? "",
      HOME: pastaTeste,
      NOTAS_ARQUIVO_AMBIENTE: "/dev/null",
      RCLONE_CONFIG: join(pastaTeste, "rclone.conf"),
      NOTAS_DIR: notas,
      NOTAS_REMOTO: destino,
      NOTAS_ESTADO_DIR: estado,
      ...variaveis,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const codigoSaida = await processo.exited;
  const situacao = JSON.parse(await readFile(join(estado, "sincronizacao.json"), "utf8")) as {
    estado: string;
    quando: string;
    mensagem: string;
  };
  return { codigoSaida, situacao };
}

/** Todos os arquivos do destino, com caminho relativo, em ordem. */
async function arquivosNoDestino(): Promise<string[]> {
  const entradas = await readdir(destino, { recursive: true, withFileTypes: true });
  return entradas
    .filter((entrada) => entrada.isFile())
    .map((entrada) => join(entrada.parentPath.slice(destino.length + 1), entrada.name))
    .sort();
}

// ---------------------------------------------------------------------------
// O Drive recebe um espelho da pasta das notas, menos o que é oculto: a
// lixeira local, a marca .notas e os temporários do salvamento ficam só no
// computador. A situação gravada diz "ok" com o horário.
// ---------------------------------------------------------------------------

describe.skipIf(!RCLONE_INSTALADO)("cópia normal", () => {
  test("copia as notas e deixa de fora tudo que é oculto", async () => {
    await writeFile(join(notas, "Trabalho", "Pauta.md"), "# Pauta");
    await writeFile(join(notas, "Trabalho", ".Pauta.md.abc123.tmp"), "temporário");
    await mkdir(join(notas, ".lixeira", "2026-12-10_10-00-00", "Velho"), { recursive: true });
    await writeFile(join(notas, ".lixeira", "2026-12-10_10-00-00", "Velho", "Apagada.md"), "x");

    const { codigoSaida, situacao } = await sincronizar();

    expect(codigoSaida).toBe(0);
    expect(situacao.estado).toBe("ok");
    expect(situacao.mensagem).toBe("");
    expect(Number.isNaN(Date.parse(situacao.quando))).toBe(false);
    expect(await arquivosNoDestino()).toEqual(["Trabalho/Pauta.md"]);
  });

  test("exclusão e renomeação locais chegam ao destino", async () => {
    await writeFile(join(notas, "Trabalho", "Fica.md"), "fica");
    await writeFile(join(notas, "Trabalho", "Sai.md"), "sai");
    await writeFile(join(notas, "Trabalho", "Rascunho.md"), "texto");
    await sincronizar();

    await rm(join(notas, "Trabalho", "Sai.md"));
    await rename(join(notas, "Trabalho", "Rascunho.md"), join(notas, "Trabalho", "Final.md"));
    const { codigoSaida } = await sincronizar();

    expect(codigoSaida).toBe(0);
    expect(await arquivosNoDestino()).toEqual(["Trabalho/Fica.md", "Trabalho/Final.md"]);
  });
});

// ---------------------------------------------------------------------------
// Travas contra perder o Drive. Sem a marca .notas a pasta pode ter sumido ou
// estar vazia por acidente, e copiar apagaria tudo: o script não copia nada.
// Uma cópia que apagaria mais que NOTAS_MAX_APAGAR arquivos não acontece, em
// rodada nenhuma (o --max-delete sozinho apagaria um lote por rodada), até o
// limite ser aumentado à mão. Renomear é mover, não conta como exclusão.
// ---------------------------------------------------------------------------

describe.skipIf(!RCLONE_INSTALADO)("travas", () => {
  test("sem a marca não copia nem apaga nada", async () => {
    await writeFile(join(notas, "Trabalho", "Importante.md"), "não pode sumir");
    await sincronizar();
    await rm(join(notas, "Trabalho"), { recursive: true });
    await rm(join(notas, ".notas"));

    const { codigoSaida, situacao } = await sincronizar();

    expect(codigoSaida).toBe(4);
    expect(situacao.estado).toBe("erro");
    expect(situacao.mensagem).toContain(".notas");
    expect(await arquivosNoDestino()).toEqual(["Trabalho/Importante.md"]);
  });

  test("acima do limite de exclusões nada é apagado, em nenhuma rodada", async () => {
    for (const titulo of ["Um", "Dois", "Três"]) {
      await writeFile(join(notas, "Trabalho", `${titulo}.md`), titulo);
    }
    await sincronizar();
    await rm(join(notas, "Trabalho"), { recursive: true });

    const primeira = await sincronizar({ NOTAS_MAX_APAGAR: "2" });
    const segunda = await sincronizar({ NOTAS_MAX_APAGAR: "2" });

    expect(primeira.codigoSaida).toBe(5);
    expect(primeira.situacao.estado).toBe("erro");
    expect(primeira.situacao.mensagem).toContain("apagaria 3 arquivos");
    expect(primeira.situacao.mensagem).toContain("NOTAS_MAX_APAGAR=3");
    expect(segunda.codigoSaida).toBe(5);
    expect(await arquivosNoDestino()).toEqual(["Trabalho/Dois.md", "Trabalho/Três.md", "Trabalho/Um.md"]);
  });

  test("com o limite aumentado à mão, a exclusão acontece", async () => {
    for (const titulo of ["Um", "Dois", "Três"]) {
      await writeFile(join(notas, "Trabalho", `${titulo}.md`), titulo);
    }
    await sincronizar();
    await rm(join(notas, "Trabalho"), { recursive: true });

    const { codigoSaida, situacao } = await sincronizar({ NOTAS_MAX_APAGAR: "3" });

    expect(codigoSaida).toBe(0);
    expect(situacao.estado).toBe("ok");
    expect(await arquivosNoDestino()).toEqual([]);
  });

  test("renomear não conta como exclusão", async () => {
    for (const titulo of ["Um", "Dois"]) {
      await writeFile(join(notas, "Trabalho", `${titulo}.md`), `conteúdo de ${titulo}`);
    }
    await sincronizar();
    await rename(join(notas, "Trabalho"), join(notas, "Projetos"));

    const { codigoSaida } = await sincronizar({ NOTAS_MAX_APAGAR: "0" });

    expect(codigoSaida).toBe(0);
    expect(await arquivosNoDestino()).toEqual(["Projetos/Dois.md", "Projetos/Um.md"]);
  });
});

// ---------------------------------------------------------------------------
// Sem rclone ou sem o remoto do Drive configurado, a situação é "não
// configurado" (saída 3), que a tela mostra como pendência de instalação, e
// não como falha de cópia.
// ---------------------------------------------------------------------------

describe("não configurado", () => {
  test("sem rclone", async () => {
    const { codigoSaida, situacao } = await sincronizar({ RCLONE: join(pastaTeste, "nao-existe") });

    expect(codigoSaida).toBe(3);
    expect(situacao.estado).toBe("nao-configurado");
    expect(situacao.mensagem).toContain("instalar.sh");
  });

  test.skipIf(!RCLONE_INSTALADO)("remoto do Drive não configurado", async () => {
    const { codigoSaida, situacao } = await sincronizar({ NOTAS_REMOTO: "gdrive:Notas" });

    expect(codigoSaida).toBe(3);
    expect(situacao.estado).toBe("nao-configurado");
    expect(situacao.mensagem).toContain("conectar-drive.sh");
    expect(existsSync(destino)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// O notas.env do usuário completa o que falta, mas nunca vence uma variável
// que já veio do ambiente (é assim que o teste e um comando à mão mandam).
// ---------------------------------------------------------------------------

describe.skipIf(!RCLONE_INSTALADO)("notas.env", () => {
  test("completa variável ausente e não sobrescreve a presente", async () => {
    const arquivoAmbiente = join(pastaTeste, "notas.env");
    const destinoDoArquivo = join(pastaTeste, "DriveDoArquivo");
    await writeFile(
      arquivoAmbiente,
      `# comentário\nNOTAS_REMOTO=${destinoDoArquivo}\nNOTAS_DIR=/nao/deve/valer\n`,
    );
    await writeFile(join(notas, "Trabalho", "Pauta.md"), "x");

    const processo = Bun.spawn([SCRIPT], {
      env: {
        PATH: process.env.PATH ?? "",
        HOME: pastaTeste,
        NOTAS_ARQUIVO_AMBIENTE: arquivoAmbiente,
        RCLONE_CONFIG: join(pastaTeste, "rclone.conf"),
        NOTAS_DIR: notas,
        NOTAS_ESTADO_DIR: estado,
      },
    });

    expect(await processo.exited).toBe(0);
    expect(existsSync(join(destinoDoArquivo, "Trabalho", "Pauta.md"))).toBe(true);
  });
});
