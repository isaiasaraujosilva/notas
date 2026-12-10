// Ponto de entrada do serviço notas.service.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { ARQUIVO_MARCA } from "./caminhos.ts";
import { lerConfiguracao } from "./config.ts";
import { compilarPagina } from "./http/pagina.ts";
import { iniciarServidor } from "./servidor.ts";
import { criarAgendador } from "./sincronizacao/agendador.ts";
import { criarExecutorDoScript } from "./sincronizacao/executor.ts";
import { lerSituacaoGravada } from "./sincronizacao/situacao.ts";

const configuracao = lerConfiguracao(process.env);

// A raiz não é recriada aqui: se ela sumiu, recriá-la vazia (com a marca)
// faria a próxima sincronização apagar o Drive. O instalador recria trazendo
// antes do Drive o que já estiver lá.
if (!existsSync(join(configuracao.raiz, ARQUIVO_MARCA))) {
  console.error(
    `A pasta das notas (${configuracao.raiz}) não existe ou está sem o arquivo ${ARQUIVO_MARCA}. ` +
      "Rode scripts/instalar.sh: ele recria a pasta trazendo do Drive as notas que já estiverem lá.",
  );
  process.exit(1);
}

/** Prazo para a última cópia ao desligar (o systemd espera até 90 s). */
const PRAZO_COPIA_AO_DESLIGAR_MS = 30_000;

const arquivosDaPagina = await compilarPagina(join(import.meta.dir, "..", "web", "index.html"));

const agendador = criarAgendador({
  executar: criarExecutorDoScript(configuracao.scriptSincronizacao),
  esperaMs: configuracao.esperaSincronizacaoMs,
  aoFalhar: (erro) => console.error("Sincronização com o Drive falhou:", erro),
});

const servidor = iniciarServidor({
  raiz: configuracao.raiz,
  porta: configuracao.porta,
  arquivosDaPagina,
  agendador,
  lerSituacao: () => lerSituacaoGravada(join(configuracao.pastaEstado, "sincronizacao.json")),
});

console.log(`Notas em http://127.0.0.1:${servidor.port}/ — pasta ${configuracao.raiz}`);

/**
 * Ao desligar (logout, desligamento), uma cópia que estava esperando a
 * digitação parar roda na hora, com prazo: senão a última edição só chegaria ao
 * Drive no próximo login.
 */
async function desligar(): Promise<void> {
  if (agendador.parar()) {
    await Promise.race([agendador.sincronizarAgora(), Bun.sleep(PRAZO_COPIA_AO_DESLIGAR_MS)]);
  }
  await servidor.stop();
  process.exit(0);
}
process.on("SIGTERM", () => void desligar());
process.on("SIGINT", () => void desligar());
