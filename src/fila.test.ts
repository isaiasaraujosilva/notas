import { describe, expect, test } from "bun:test";
import { criarFila } from "./fila.ts";

// ---------------------------------------------------------------------------
// As alterações no disco passam uma de cada vez: a segunda só começa quando a
// primeira termina, mesmo que tenham chegado juntas. Uma falha não trava a
// fila e chega só a quem pediu aquela tarefa.
// ---------------------------------------------------------------------------

describe("criarFila", () => {
  test("tarefas que chegam juntas rodam uma depois da outra, na ordem", async () => {
    const enfileirar = criarFila();
    const registro: string[] = [];
    const tarefa = (nome: string, esperaMs: number) => async () => {
      registro.push(`começa ${nome}`);
      await Bun.sleep(esperaMs);
      registro.push(`termina ${nome}`);
      return nome;
    };

    const resultados = await Promise.all([enfileirar(tarefa("a", 20)), enfileirar(tarefa("b", 1))]);

    expect(resultados).toEqual(["a", "b"]);
    expect(registro).toEqual(["começa a", "termina a", "começa b", "termina b"]);
  });

  test("uma falha chega a quem pediu e não trava as próximas", async () => {
    const enfileirar = criarFila();

    const falha = enfileirar(async () => {
      throw new Error("disco cheio");
    });
    const seguinte = enfileirar(async () => "ok");

    await expect(falha).rejects.toThrow("disco cheio");
    expect(await seguinte).toBe("ok");
  });
});
