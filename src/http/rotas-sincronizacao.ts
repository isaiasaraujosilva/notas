import type { Agendador } from "../sincronizacao/agendador.ts";
import type { SituacaoGravada } from "../sincronizacao/situacao.ts";
import type { SituacaoSincronizacao } from "../tipos.ts";
import type { Manipulador } from "./manipuladores.ts";
import { respostaJson } from "./respostas.ts";

export type FontesDaSituacao = {
  agendador: Pick<Agendador, "sincronizarAgora" | "estaRodando">;
  lerSituacao: () => Promise<SituacaoGravada>;
};

async function situacaoAtual(fontes: FontesDaSituacao): Promise<SituacaoSincronizacao> {
  return { ...(await fontes.lerSituacao()), rodando: fontes.agendador.estaRodando() };
}

/** GET /api/sincronizacao */
export function rotaVerSincronizacao(fontes: FontesDaSituacao): Manipulador {
  return async () => respostaJson(await situacaoAtual(fontes));
}

/**
 * POST /api/sincronizacao — começa uma cópia e responde na hora, sem esperar
 * o Drive (que pode demorar); a tela acompanha pelo GET.
 */
export function rotaSincronizarAgora(fontes: FontesDaSituacao): Manipulador {
  return async () => {
    void fontes.agendador.sincronizarAgora();
    return respostaJson(await situacaoAtual(fontes), 202);
  };
}
