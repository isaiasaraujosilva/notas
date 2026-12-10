import { describe, expect, test } from "bun:test";
import { explicarErroDoRclone, interpretarSituacao } from "./situacao.ts";

// ---------------------------------------------------------------------------
// O script grava {estado, quando, mensagem}. Sem arquivo, a cópia nunca rodou.
// Arquivo corrompido não derruba a tela: vira um erro explicado. Mensagem de
// erro conhecida do rclone ganha uma explicação com o que fazer.
// ---------------------------------------------------------------------------

describe("interpretarSituacao", () => {
  test("sem arquivo é nunca", () => {
    expect(interpretarSituacao(null)).toEqual({ estado: "nunca", quando: null, mensagem: null });
  });

  test("ok com mensagem vazia vira mensagem nula", () => {
    const texto = '{"estado":"ok","quando":"2026-12-10T14:32:05-03:00","mensagem":""}';
    expect(interpretarSituacao(texto)).toEqual({
      estado: "ok",
      quando: "2026-12-10T14:32:05-03:00",
      mensagem: null,
    });
  });

  test("não configurado mantém a mensagem do script", () => {
    const texto = '{"estado":"nao-configurado","quando":"2026-12-10T14:32:05-03:00","mensagem":"rclone não instalado"}';
    expect(interpretarSituacao(texto).mensagem).toBe("rclone não instalado");
  });

  test("erro do rclone ganha explicação", () => {
    const texto = '{"estado":"erro","quando":"x","mensagem":"Failed to sync: dial tcp: lookup www.googleapis.com: no such host"}';
    expect(interpretarSituacao(texto).mensagem).toContain("Sem conexão");
  });

  test("JSON quebrado ou estado desconhecido viram erro de arquivo ilegível", () => {
    expect(interpretarSituacao("{quebrado").estado).toBe("erro");
    expect(interpretarSituacao('{"estado":"talvez"}').mensagem).toContain("ilegível");
    expect(interpretarSituacao('{"estado":"nunca"}').mensagem).toContain("ilegível");
    expect(interpretarSituacao("[]").estado).toBe("erro");
  });
});

describe("explicarErroDoRclone", () => {
  test("limite de exclusões", () => {
    expect(explicarErroDoRclone("Fatal error: max delete limit reached")).toContain("NOTAS_MAX_APAGAR");
  });

  test("token expirado ou revogado", () => {
    expect(explicarErroDoRclone('oauth2: cannot fetch token: 400 Bad Request "invalid_grant"')).toContain(
      "--reconectar",
    );
  });

  test("mensagem desconhecida passa como veio", () => {
    expect(explicarErroDoRclone("algo inesperado")).toBe("algo inesperado");
  });
});
