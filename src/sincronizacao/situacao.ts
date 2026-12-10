// Lê o que scripts/sincronizar.sh gravou sobre a última cópia para o Drive e
// traduz para o que a barra inferior mostra.

import { readFile } from "node:fs/promises";
import type { EstadoSincronizacao, SituacaoSincronizacao } from "../tipos.ts";

export type SituacaoGravada = Omit<SituacaoSincronizacao, "rodando">;

const ESTADOS_GRAVADOS: ReadonlySet<string> = new Set<EstadoSincronizacao>(["ok", "erro", "nao-configurado"]);

const NUNCA_RODOU: SituacaoGravada = { estado: "nunca", quando: null, mensagem: null };

/** Situação gravada no arquivo, ou "nunca" se ele ainda não existe. */
export async function lerSituacaoGravada(arquivo: string): Promise<SituacaoGravada> {
  const texto = await readFile(arquivo, "utf8").catch(() => null);
  return interpretarSituacao(texto);
}

/** Interpreta o JSON gravado pelo script; texto ilegível vira erro explicado. */
export function interpretarSituacao(texto: string | null): SituacaoGravada {
  if (texto === null) {
    return NUNCA_RODOU;
  }
  let gravado: unknown;
  try {
    gravado = JSON.parse(texto);
  } catch {
    return { estado: "erro", quando: null, mensagem: "O arquivo de situação da sincronização está ilegível." };
  }
  if (!ehSituacaoGravada(gravado)) {
    return { estado: "erro", quando: null, mensagem: "O arquivo de situação da sincronização está ilegível." };
  }
  const mensagem = gravado.mensagem ? gravado.mensagem : null;
  return {
    estado: gravado.estado,
    quando: gravado.quando ?? null,
    mensagem: gravado.estado === "erro" && mensagem ? explicarErroDoRclone(mensagem) : mensagem,
  };
}

/**
 * Troca as mensagens mais comuns do rclone por uma explicação com o que
 * fazer. O que não reconhece passa como veio.
 */
export function explicarErroDoRclone(mensagem: string): string {
  // Segunda trava do sincronizar.sh (a primeira, a simulação, já grava a
  // própria mensagem): a pasta mudou entre a simulação e a cópia.
  if (/max.?delete/i.test(mensagem)) {
    return (
      "A cópia parou por segurança: apagaria muitos arquivos no Drive de uma vez. " +
      "Se foi de propósito (excluiu um caderno grande), rode: NOTAS_MAX_APAGAR=1000 scripts/sincronizar.sh"
    );
  }
  if (/no such host|dial tcp|network is unreachable|connection refused|i\/o timeout|handshake timeout/i.test(mensagem)) {
    return "Sem conexão com o Google Drive. A cópia tenta de novo sozinha.";
  }
  if (/invalid_grant|token.*(expired|revoked)|unauthorized|couldn't fetch token/i.test(mensagem)) {
    return "O acesso ao Google Drive expirou ou foi revogado. Rode: scripts/conectar-drive.sh --reconectar";
  }
  return mensagem;
}

function ehSituacaoGravada(
  valor: unknown,
): valor is { estado: Exclude<EstadoSincronizacao, "nunca">; quando?: string; mensagem?: string } {
  if (typeof valor !== "object" || valor === null) {
    return false;
  }
  const campos = valor as Record<string, unknown>;
  return (
    typeof campos.estado === "string" &&
    ESTADOS_GRAVADOS.has(campos.estado) &&
    (campos.quando === undefined || typeof campos.quando === "string") &&
    (campos.mensagem === undefined || typeof campos.mensagem === "string")
  );
}
