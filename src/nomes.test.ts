import { describe, expect, test } from "bun:test";
import { ErroNotas } from "./erros.ts";
import {
  MAXIMO_CARACTERES_NOME,
  nomeExistenteSeguro,
  primeiroNomeLivre,
  validarNomeNovo,
} from "./nomes.ts";

// ---------------------------------------------------------------------------
// O nome digitado vira nome de pasta ou de arquivo. Ele é aparado e
// normalizado em NFC (o "ç" digitado e o "ç" composto viram o mesmo arquivo) e
// recusado quando poderia sair da pasta das notas, esconder-se (ponto
// inicial) ou quebrar o nome em outro sistema que abra a pasta do Drive.
// ---------------------------------------------------------------------------

/** Motivo da recusa, para conferir que a mensagem fala do problema certo. */
function motivoDaRecusa(digitado: string): string {
  try {
    validarNomeNovo(digitado);
  } catch (erro) {
    if (erro instanceof ErroNotas && erro.codigo === "nome-invalido") {
      return erro.message;
    }
    throw erro;
  }
  throw new Error(`"${digitado}" deveria ter sido recusado`);
}

describe("validarNomeNovo", () => {
  test("apara os espaços das pontas", () => {
    expect(validarNomeNovo("  Reunião de terça  ")).toBe("Reunião de terça");
  });

  test("normaliza para NFC", () => {
    const decomposto = "Ação";
    expect(validarNomeNovo(decomposto)).toBe("Ação");
  });

  test("aceita acento, número, hífen, parênteses e emoji", () => {
    expect(validarNomeNovo("Ideias (2026) - v2 🚀")).toBe("Ideias (2026) - v2 🚀");
  });

  test("recusa vazio e só espaços", () => {
    expect(motivoDaRecusa("")).toContain("vazio");
    expect(motivoDaRecusa("   ")).toContain("vazio");
  });

  test("recusa barra, contrabarra e os caracteres que o Windows não aceita", () => {
    for (const proibido of ["a/b", "a\\b", "a:b", "a*b", "a?b", 'a"b', "a<b", "a>b", "a|b"]) {
      expect(motivoDaRecusa(proibido)).toContain("caracteres");
    }
  });

  test("recusa caractere de controle", () => {
    expect(motivoDaRecusa("linha\nquebrada")).toContain("invisível");
    expect(motivoDaRecusa("nul\u0000")).toContain("invisível");
  });

  test("recusa ponto inicial, inclusive . e ..", () => {
    expect(motivoDaRecusa(".oculto")).toContain("ponto");
    expect(motivoDaRecusa(".")).toContain("ponto");
    expect(motivoDaRecusa("..")).toContain("ponto");
  });

  test("aceita até 100 caracteres e recusa o 101º", () => {
    const cemLetras = "a".repeat(MAXIMO_CARACTERES_NOME);
    expect(validarNomeNovo(cemLetras)).toBe(cemLetras);
    expect(motivoDaRecusa(`${cemLetras}a`)).toContain("100 caracteres");
  });

  test("recusa nome curto em caracteres mas longo em bytes", () => {
    const oitentaEmojis = "🚀".repeat(80);
    expect(motivoDaRecusa(oitentaEmojis)).toContain("longo demais");
  });
});

// ---------------------------------------------------------------------------
// Um nome que já está no disco ou chegou pela URL só precisa ser seguro para
// montar o caminho. A regra é mais frouxa que a de criar: uma pasta feita à mão
// com ":" no nome continua abrindo, mas nada que suba de pasta ou aponte para
// arquivo oculto passa.
// ---------------------------------------------------------------------------

describe("nomeExistenteSeguro", () => {
  test("aceita nome comum e nome com caractere que não se cria por aqui", () => {
    expect(nomeExistenteSeguro("Trabalho")).toBe(true);
    expect(nomeExistenteSeguro("feito: à mão")).toBe(true);
  });

  test("recusa vazio, barra, contrabarra, NUL e ponto inicial", () => {
    for (const perigoso of ["", "a/b", "../x", "a\\b", "a\u0000", ".lixeira", ".."]) {
      expect(nomeExistenteSeguro(perigoso)).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Nota nova nasce "Sem título"; se já houver, ganha o primeiro número livre.
// A comparação ignora a caixa para não criar "sem título" ao lado de
// "Sem título", que colidiriam ao baixar a pasta do Drive no Windows.
// ---------------------------------------------------------------------------

describe("primeiroNomeLivre", () => {
  test("usa a base quando está livre", () => {
    expect(primeiroNomeLivre("Sem título", ["Ideias"])).toBe("Sem título");
  });

  test("numera a partir de 2 e pula os ocupados", () => {
    expect(primeiroNomeLivre("Sem título", ["Sem título", "Sem título 2"])).toBe("Sem título 3");
  });

  test("considera ocupado o nome que só difere na caixa", () => {
    expect(primeiroNomeLivre("Sem título", ["SEM TÍTULO"])).toBe("Sem título 2");
  });
});
