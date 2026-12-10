// Configuração lida das variáveis de ambiente. Os serviços systemd recebem as
// variáveis de ~/.config/notas/notas.env, o mesmo arquivo que os scripts leem.

import { homedir } from "node:os";
import { join, resolve } from "node:path";

export type Configuracao = {
  /** Pasta das notas. */
  raiz: string;
  porta: number;
  /** Onde o script de sincronização grava situação, log e trava. */
  pastaEstado: string;
  scriptSincronizacao: string;
  /** Espera depois da última mudança antes de copiar para o Drive. */
  esperaSincronizacaoMs: number;
};

const PORTA_PADRAO = 4747;
const ESPERA_SINCRONIZACAO_PADRAO_MS = 10_000;

export function lerConfiguracao(ambiente: Record<string, string | undefined>): Configuracao {
  const casa = ambiente.HOME ?? homedir();
  const pastaEstadoDoSistema = ambiente.XDG_STATE_HOME ?? join(casa, ".local", "state");
  return {
    raiz: resolve(ambiente.NOTAS_DIR ?? join(casa, "Notas")),
    porta: numeroOuPadrao(ambiente.NOTAS_PORTA, PORTA_PADRAO),
    pastaEstado: ambiente.NOTAS_ESTADO_DIR ?? join(pastaEstadoDoSistema, "notas"),
    scriptSincronizacao: join(import.meta.dir, "..", "scripts", "sincronizar.sh"),
    esperaSincronizacaoMs: numeroOuPadrao(ambiente.NOTAS_ESPERA_SINCRONIZACAO_MS, ESPERA_SINCRONIZACAO_PADRAO_MS),
  };
}

function numeroOuPadrao(texto: string | undefined, padrao: number): number {
  const numero = Number(texto);
  return texto && Number.isInteger(numero) && numero >= 0 ? numero : padrao;
}
