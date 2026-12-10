import { describe, expect, test } from "bun:test";
import { formatarDataCurta, formatarMomento } from "./datas.ts";

// O fuso vai explícito: trocar process.env.TZ no meio da suíte não funciona
// no Bun depois que o primeiro Date foi formatado.
const FUSO = "America/Fortaleza";
const AGORA = new Date("2026-12-10T17:00:00Z"); // 14:00 em Fortaleza

// ---------------------------------------------------------------------------
// A lista de notas mostra quando cada uma mudou do jeito mais curto que ainda
// dá para entender: hora para hoje e ontem, dia e mês para o resto do ano, e o
// ano só quando é outro. "Hoje" é o dia no fuso do computador, não em UTC.
// ---------------------------------------------------------------------------

describe("formatarDataCurta", () => {
  test("hoje e ontem mostram a hora", () => {
    expect(formatarDataCurta("2026-12-10T12:32:00Z", AGORA, FUSO)).toBe("hoje, 09:32");
    expect(formatarDataCurta("2026-12-09T22:05:00Z", AGORA, FUSO)).toBe("ontem, 19:05");
  });

  test("o dia é o do fuso local: 01:30 UTC de hoje ainda é ontem em Fortaleza", () => {
    expect(formatarDataCurta("2026-12-10T01:30:00Z", AGORA, FUSO)).toBe("ontem, 22:30");
  });

  test("mesmo ano sem o ano; outro ano com o ano", () => {
    expect(formatarDataCurta("2026-03-03T15:00:00Z", AGORA, FUSO)).toBe("3 de mar.");
    expect(formatarDataCurta("2025-12-03T15:00:00Z", AGORA, FUSO)).toBe("3 de dez. de 2025");
  });
});

describe("formatarMomento", () => {
  test("hoje mostra só a hora; outro dia mostra o dia", () => {
    expect(formatarMomento("2026-12-10T16:32:00Z", AGORA, FUSO)).toBe("às 13:32");
    expect(formatarMomento("2026-12-08T16:32:00Z", AGORA, FUSO)).toBe("em 8 de dez., 13:32");
  });
});
