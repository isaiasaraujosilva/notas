// Liga as rotas da API e a página num Bun.serve escutando só em 127.0.0.1.

import type { Server } from "bun";
import { criarFila } from "./fila.ts";
import { alterando, type Manipulador, protegido } from "./http/manipuladores.ts";
import { type ArquivosDaPagina, servirArquivoDaPagina } from "./http/pagina.ts";
import { respostaDeErro } from "./http/respostas.ts";
import { rotaCriarCaderno, rotaExcluirCaderno, rotaListarCadernos, rotaRenomearCaderno } from "./http/rotas-cadernos.ts";
import {
  rotaCriarNota,
  rotaExcluirNota,
  rotaLerNota,
  rotaListarNotas,
  rotaRenomearNota,
  rotaSalvarNota,
} from "./http/rotas-notas.ts";
import { type FontesDaSituacao, rotaSincronizarAgora, rotaVerSincronizacao } from "./http/rotas-sincronizacao.ts";
import { motivoDeRecusa } from "./http/seguranca.ts";
import type { Agendador } from "./sincronizacao/agendador.ts";

export type OpcoesServidor = {
  raiz: string;
  /** 0 escolhe uma porta livre (testes). */
  porta: number;
  arquivosDaPagina: ArquivosDaPagina;
  agendador: Pick<Agendador, "avisarMudanca" | "sincronizarAgora" | "estaRodando">;
  lerSituacao: FontesDaSituacao["lerSituacao"];
  agora?: () => Date;
};

export function iniciarServidor(opcoes: OpcoesServidor): Server<undefined> {
  const agora = opcoes.agora ?? (() => new Date());
  const { raiz, agendador } = opcoes;
  const portaReal = () => servidor.port ?? opcoes.porta;
  const api = (manipulador: Manipulador) => protegido(portaReal, manipulador);
  // Toda alteração passa pela mesma fila: duas gravações da mesma nota (duas
  // janelas, o salvamento ao fechar) nunca leem a mesma versão e gravam juntas.
  const enfileirar = criarFila();
  const apiQueAltera = (manipulador: Manipulador) =>
    protegido(
      portaReal,
      alterando(
        () => agendador.avisarMudanca(),
        (requisicao) => enfileirar(() => manipulador(requisicao)),
      ),
    );
  const fontesDaSituacao: FontesDaSituacao = { agendador, lerSituacao: opcoes.lerSituacao };

  const servidor = Bun.serve({
    hostname: "127.0.0.1",
    port: opcoes.porta,
    routes: {
      "/api/cadernos": {
        GET: api(rotaListarCadernos(raiz)),
        POST: apiQueAltera(rotaCriarCaderno(raiz)),
      },
      "/api/cadernos/:caderno": {
        PATCH: apiQueAltera(rotaRenomearCaderno(raiz)),
        DELETE: apiQueAltera(rotaExcluirCaderno(raiz, agora)),
      },
      "/api/cadernos/:caderno/notas": {
        GET: api(rotaListarNotas(raiz)),
        POST: apiQueAltera(rotaCriarNota(raiz)),
      },
      "/api/cadernos/:caderno/notas/:titulo": {
        GET: api(rotaLerNota(raiz)),
        PUT: apiQueAltera(rotaSalvarNota(raiz)),
        PATCH: apiQueAltera(rotaRenomearNota(raiz)),
        DELETE: apiQueAltera(rotaExcluirNota(raiz, agora)),
      },
      "/api/sincronizacao": {
        GET: api(rotaVerSincronizacao(fontesDaSituacao)),
        POST: api(rotaSincronizarAgora(fontesDaSituacao)),
      },
    },
    fetch(requisicao) {
      const motivo = motivoDeRecusa(requisicao, portaReal());
      if (motivo !== null) {
        return respostaDeErro("proibido", motivo);
      }
      const caminho = new URL(requisicao.url).pathname;
      const arquivo = caminho.startsWith("/api/") ? null : servirArquivoDaPagina(opcoes.arquivosDaPagina, caminho);
      return arquivo ?? respostaDeErro("nao-encontrado", "Endereço não encontrado.");
    },
    error(erro) {
      console.error("Erro no servidor:", erro);
      return respostaDeErro("interno", "Algo deu errado no servidor.");
    },
  });
  return servidor;
}
