import { describe, expect, test } from "bun:test";
import { lerConfiguracao } from "./config.ts";

// ---------------------------------------------------------------------------
// Sem variável nenhuma, as notas ficam em ~/Notas, o servidor na porta 4747 e
// a situação da sincronização em ~/.local/state/notas. Valor inválido numa
// variável numérica cai no padrão em vez de derrubar o serviço.
// ---------------------------------------------------------------------------

describe("lerConfiguracao", () => {
  test("padrões a partir do HOME", () => {
    const configuracao = lerConfiguracao({ HOME: "/home/fulano" });

    expect(configuracao.raiz).toBe("/home/fulano/Notas");
    expect(configuracao.porta).toBe(4747);
    expect(configuracao.pastaEstado).toBe("/home/fulano/.local/state/notas");
    expect(configuracao.esperaSincronizacaoMs).toBe(10_000);
    expect(configuracao.scriptSincronizacao.endsWith("/scripts/sincronizar.sh")).toBe(true);
  });

  test("variáveis do notas.env vencem os padrões", () => {
    const configuracao = lerConfiguracao({
      HOME: "/home/fulano",
      NOTAS_DIR: "/dados/minhas-notas/",
      NOTAS_PORTA: "5000",
      XDG_STATE_HOME: "/estado",
      NOTAS_ESPERA_SINCRONIZACAO_MS: "0",
    });

    expect(configuracao.raiz).toBe("/dados/minhas-notas");
    expect(configuracao.porta).toBe(5000);
    expect(configuracao.pastaEstado).toBe("/estado/notas");
    expect(configuracao.esperaSincronizacaoMs).toBe(0);
  });

  test("número inválido cai no padrão", () => {
    const configuracao = lerConfiguracao({ HOME: "/h", NOTAS_PORTA: "abc", NOTAS_ESPERA_SINCRONIZACAO_MS: "-5" });

    expect(configuracao.porta).toBe(4747);
    expect(configuracao.esperaSincronizacaoMs).toBe(10_000);
  });
});
