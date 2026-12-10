import { describe, expect, test } from "bun:test";
import type { SituacaoSincronizacao } from "../src/tipos.ts";
import { rotuloDaSincronizacao, rotuloDoSalvamento } from "./rotulos.ts";

const FUSO = "America/Fortaleza";
const AGORA = new Date("2026-12-10T17:00:00Z");

/** Situação do Drive com o que o teste quiser mudar. */
function situacao(mudancas: Partial<SituacaoSincronizacao>): SituacaoSincronizacao {
  return { estado: "ok", quando: "2026-12-10T16:32:00Z", mensagem: null, rodando: false, ...mudancas };
}

// ---------------------------------------------------------------------------
// A barra do Drive põe na frente o que mais importa: servidor fora do ar antes
// de tudo, depois cópia em andamento, e só então o resultado da última cópia.
// Erro e falta de configuração mostram a mensagem com o que fazer.
// ---------------------------------------------------------------------------

describe("rotuloDaSincronizacao", () => {
  test("servidor fora do ar vence qualquer situação", () => {
    expect(rotuloDaSincronizacao(situacao({}), false, AGORA, FUSO)).toEqual({
      texto: "Servidor do Notas fora do ar — systemctl --user restart notas",
      tom: "erro",
    });
  });

  test("cópia rodando aparece mesmo com erro anterior", () => {
    expect(rotuloDaSincronizacao(situacao({ estado: "erro", rodando: true }), true, AGORA, FUSO).tom).toBe("ocupado");
  });

  test("ok mostra a hora da última cópia", () => {
    expect(rotuloDaSincronizacao(situacao({}), true, AGORA, FUSO)).toEqual({
      texto: "Google Drive: sincronizado às 13:32",
      tom: "normal",
    });
  });

  test("não configurado e erro mostram a mensagem", () => {
    const naoConfigurado = situacao({ estado: "nao-configurado", mensagem: "Google Drive não conectado. Rode scripts/conectar-drive.sh." });
    expect(rotuloDaSincronizacao(naoConfigurado, true, AGORA, FUSO)).toEqual({
      texto: "Google Drive não conectado. Rode scripts/conectar-drive.sh.",
      tom: "aviso",
    });
    const erro = situacao({ estado: "erro", mensagem: "Sem conexão com o Google Drive." });
    expect(rotuloDaSincronizacao(erro, true, AGORA, FUSO).tom).toBe("erro");
  });

  test("antes da primeira resposta e antes da primeira cópia", () => {
    expect(rotuloDaSincronizacao(null, true, AGORA, FUSO).texto).toContain("verificando");
    expect(rotuloDaSincronizacao(situacao({ estado: "nunca", quando: null }), true, AGORA, FUSO).tom).toBe("aviso");
  });
});

describe("rotuloDoSalvamento", () => {
  test("cada situação tem texto e tom", () => {
    expect(rotuloDoSalvamento("salvo")).toEqual({ texto: "Salvo", tom: "normal" });
    expect(rotuloDoSalvamento("salvando").tom).toBe("ocupado");
    expect(rotuloDoSalvamento("erro").tom).toBe("erro");
    expect(rotuloDoSalvamento("recusado", "Caderno não encontrado.")).toEqual({
      texto: "Não salvou: Caderno não encontrado.",
      tom: "erro",
    });
    expect(rotuloDoSalvamento("conflito").texto).toContain("resolver");
  });
});
