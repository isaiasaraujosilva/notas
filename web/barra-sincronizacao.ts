// Barra inferior: situação da cópia para o Google Drive e o botão
// "Sincronizar agora". Consulta o servidor a cada 10 s, e a cada 1,5 s
// enquanto uma cópia está rodando.

import * as api from "./api.ts";
import { elemento, icone } from "./dom.ts";
import type { EstadoDaTela } from "./estado.ts";
import { ICONE_SINCRONIZAR } from "./icones.ts";
import { type Loja, assinarFatia } from "./loja.ts";
import { rotuloDaSincronizacao } from "./rotulos.ts";

const INTERVALO_NORMAL_MS = 10_000;
const INTERVALO_RODANDO_MS = 1500;

export function montarBarraSincronizacao(barra: HTMLElement, loja: Loja<EstadoDaTela>): void {
  const texto = elemento("span", { classe: "texto-sincronizacao", atributos: { "aria-live": "polite" } });
  const botao = elemento(
    "button",
    { classe: "botao botao-discreto", atributos: { type: "button" } },
    [icone(ICONE_SINCRONIZAR), elemento("span", { texto: "Sincronizar agora" })],
  );
  barra.append(texto, botao);

  let proximaConsulta: ReturnType<typeof setTimeout> | undefined;

  function agendarConsulta(): void {
    clearTimeout(proximaConsulta);
    const rodando = loja.obter().sincronizacao?.rodando ?? false;
    proximaConsulta = setTimeout(consultar, rodando ? INTERVALO_RODANDO_MS : INTERVALO_NORMAL_MS);
  }

  async function consultar(): Promise<void> {
    try {
      loja.atualizar({ sincronizacao: await api.verSincronizacao(), servidorRespondendo: true });
    } catch {
      loja.atualizar({ servidorRespondendo: false });
    }
    agendarConsulta();
  }

  botao.addEventListener("click", async () => {
    botao.disabled = true;
    try {
      loja.atualizar({ sincronizacao: await api.sincronizarAgora(), servidorRespondendo: true });
    } catch {
      loja.atualizar({ servidorRespondendo: false });
    }
    botao.disabled = false;
    clearTimeout(proximaConsulta);
    proximaConsulta = setTimeout(consultar, INTERVALO_RODANDO_MS);
  });

  assinarFatia(
    loja,
    (estado) => [estado.sincronizacao, estado.servidorRespondendo] as const,
    (estado) => {
      const rotulo = rotuloDaSincronizacao(estado.sincronizacao, estado.servidorRespondendo, new Date());
      texto.textContent = rotulo.texto;
      texto.title = rotulo.texto;
      barra.dataset.tom = rotulo.tom;
    },
  );

  void consultar();
}
