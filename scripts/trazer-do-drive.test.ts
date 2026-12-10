// Roda o scripts/trazer-do-drive.sh de verdade, com uma pasta local no lugar
// do Google Drive.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = join(import.meta.dir, "trazer-do-drive.sh");
const RCLONE_INSTALADO = Bun.which("rclone") !== null;

let pastaTeste: string;
let notas: string;
let drive: string;

beforeEach(async () => {
  pastaTeste = await mkdtemp(join(tmpdir(), "notas-trazer-"));
  notas = join(pastaTeste, "Notas");
  drive = join(pastaTeste, "Drive");
});

afterEach(async () => {
  await rm(pastaTeste, { recursive: true, force: true });
});

/** Roda o script isolado do rclone.conf e do notas.env do usuário. */
async function trazer(variaveis: Record<string, string> = {}): Promise<number> {
  const processo = Bun.spawn([SCRIPT], {
    env: {
      PATH: process.env.PATH ?? "",
      HOME: pastaTeste,
      NOTAS_ARQUIVO_AMBIENTE: "/dev/null",
      RCLONE_CONFIG: join(pastaTeste, "rclone.conf"),
      NOTAS_DIR: notas,
      NOTAS_REMOTO: drive,
      ...variaveis,
    },
    stdout: "ignore",
    stderr: "ignore",
  });
  return processo.exited;
}

// ---------------------------------------------------------------------------
// Num computador novo (ou numa pasta recriada), o que já está no Drive desce
// antes da primeira cópia, que é de um sentido só e apagaria do Drive o que
// não estivesse aqui. Nada local é sobrescrito nem apagado: uma nota que existe
// nos dois lados fica com a versão local.
// ---------------------------------------------------------------------------

describe.skipIf(!RCLONE_INSTALADO)("trazer do Drive", () => {
  test("pasta local inexistente recebe tudo o que está no Drive, menos o oculto", async () => {
    await mkdir(join(drive, "Trabalho"), { recursive: true });
    await writeFile(join(drive, "Trabalho", "Pauta.md"), "do Drive");
    await writeFile(join(drive, ".oculto"), "x");

    expect(await trazer()).toBe(0);

    expect(await readFile(join(notas, "Trabalho", "Pauta.md"), "utf8")).toBe("do Drive");
    expect(existsSync(join(notas, ".oculto"))).toBe(false);
  });

  test("não sobrescreve nem apaga nota local", async () => {
    await mkdir(join(drive, "Trabalho"), { recursive: true });
    await writeFile(join(drive, "Trabalho", "Pauta.md"), "versão do Drive");
    await writeFile(join(drive, "Trabalho", "Só no Drive.md"), "desce");
    await mkdir(join(notas, "Trabalho"), { recursive: true });
    await writeFile(join(notas, "Trabalho", "Pauta.md"), "versão local");
    await writeFile(join(notas, "Trabalho", "Só aqui.md"), "fica");

    expect(await trazer()).toBe(0);

    expect(await readFile(join(notas, "Trabalho", "Pauta.md"), "utf8")).toBe("versão local");
    expect(await readFile(join(notas, "Trabalho", "Só aqui.md"), "utf8")).toBe("fica");
    expect(await readFile(join(notas, "Trabalho", "Só no Drive.md"), "utf8")).toBe("desce");
  });

  test("Drive ainda sem a pasta das notas não é erro", async () => {
    expect(await trazer()).toBe(0);
  });

  test("remoto do Drive não configurado não é erro", async () => {
    expect(await trazer({ NOTAS_REMOTO: "gdrive:Notas" })).toBe(0);
  });
});
