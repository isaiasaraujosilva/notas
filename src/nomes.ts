// Regras de nome de caderno e de nota. O nome vira nome de pasta ou de arquivo,
// então as regras protegem o disco (nada de sair da pasta das notas) e o Drive
// (nada de caractere que outro sistema não aceite).

import { ErroNotas } from "./erros.ts";

export const MAXIMO_CARACTERES_NOME = 100;
/** ext4 aceita 255 bytes por nome; sobra espaço para ".md" e para temporários. */
export const MAXIMO_BYTES_NOME = 200;

const CARACTERES_PROIBIDOS = /[/\\:*?"<>|]/;
const CARACTERES_DE_CONTROLE = /[\u0000-\u001f\u007f]/;

/**
 * Valida o nome que o usuário digitou para criar ou renomear algo. Devolve o
 * nome limpo (aparado e em NFC) ou lança ErroNotas "nome-invalido" com o
 * motivo escrito para o usuário.
 */
export function validarNomeNovo(digitado: string): string {
  const nome = digitado.trim().normalize("NFC");
  if (nome.length === 0) {
    throw new ErroNotas("nome-invalido", "O nome não pode ficar vazio.");
  }
  if ([...nome].length > MAXIMO_CARACTERES_NOME) {
    throw new ErroNotas(
      "nome-invalido",
      `O nome pode ter no máximo ${MAXIMO_CARACTERES_NOME} caracteres.`,
    );
  }
  if (new TextEncoder().encode(nome).length > MAXIMO_BYTES_NOME) {
    throw new ErroNotas("nome-invalido", "O nome é longo demais.");
  }
  if (CARACTERES_PROIBIDOS.test(nome)) {
    throw new ErroNotas(
      "nome-invalido",
      'O nome não pode ter nenhum destes caracteres: / \\ : * ? " < > |',
    );
  }
  if (CARACTERES_DE_CONTROLE.test(nome)) {
    throw new ErroNotas("nome-invalido", "O nome tem um caractere invisível.");
  }
  if (nome.startsWith(".")) {
    throw new ErroNotas("nome-invalido", "O nome não pode começar com ponto.");
  }
  return nome;
}

/**
 * Diz se um nome que já está no disco (ou que chegou na URL) é seguro para
 * montar um caminho: não vazio, sem barra, sem NUL e sem ponto no começo.
 * É mais frouxa que validarNomeNovo de propósito: uma pasta criada à mão com
 * ":" no nome continua aparecendo e abrindo, só não pode ser criada por aqui.
 */
export function nomeExistenteSeguro(nome: string): boolean {
  return (
    nome.length > 0 &&
    !nome.includes("/") &&
    !nome.includes("\\") &&
    !nome.includes("\u0000") &&
    !nome.startsWith(".")
  );
}

/**
 * Primeiro nome livre a partir de `base`: "Sem título", "Sem título 2",
 * "Sem título 3"… comparando sem diferenciar maiúsculas de minúsculas, para
 * não criar dois arquivos que só diferem na caixa.
 */
export function primeiroNomeLivre(base: string, ocupados: Iterable<string>): string {
  const ocupadosMinusculos = new Set([...ocupados].map((nome) => nome.toLowerCase()));
  if (!ocupadosMinusculos.has(base.toLowerCase())) {
    return base;
  }
  for (let sufixo = 2; ; sufixo++) {
    const candidato = `${base} ${sufixo}`;
    if (!ocupadosMinusculos.has(candidato.toLowerCase())) {
      return candidato;
    }
  }
}
