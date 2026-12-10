// Monta a página: estado, sessão de edição, ações, painéis e atalhos.

import { criarAcoesCadernos } from "./acoes-cadernos.ts";
import { criarAcoesNotas } from "./acoes-notas.ts";
import { montarBarraSincronizacao } from "./barra-sincronizacao.ts";
import { criarDialogos } from "./dialogos.ts";
import { exigirElemento } from "./dom.ts";
import { ESTADO_INICIAL } from "./estado.ts";
import { criarLoja } from "./loja.ts";
import { montarPainelCadernos } from "./painel-cadernos.ts";
import { montarPainelEditor } from "./painel-editor.ts";
import { montarPainelNotas } from "./painel-notas.ts";
import { criarConversorMarkdown } from "./previsualizacao.ts";
import { type SessaoDeEdicao, criarSessaoDeEdicao } from "./sessao.ts";

const loja = criarLoja(ESTADO_INICIAL);
const dialogos = criarDialogos();
const sessao = criarSessaoDeEdicao(loja, dialogos);
const acoesNotas = criarAcoesNotas({ loja, sessao, dialogos });
const acoesCadernos = criarAcoesCadernos({ loja, sessao, dialogos }, acoesNotas);

montarPainelCadernos(exigirElemento("painel-cadernos"), loja, acoesCadernos);
montarPainelNotas(exigirElemento("painel-notas"), loja, acoesNotas);
montarPainelEditor(exigirElemento("painel-editor"), {
  loja,
  sessao,
  acoes: acoesNotas,
  converter: criarConversorMarkdown(window),
});
montarBarraSincronizacao(exigirElemento("barra-sincronizacao"), loja);
ligarJanela(sessao);

void acoesCadernos.iniciar();

/**
 * Ctrl+S grava na hora. Esconder a janela grava o pendente. Fechar com algo
 * pendente dispara a gravação mesmo assim e pede confirmação ao navegador.
 * Voltar à janela atualiza as listas (algo pode ter mudado por fora).
 */
function ligarJanela(sessaoAberta: SessaoDeEdicao): void {
  window.addEventListener("keydown", (evento) => {
    if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === "s") {
      evento.preventDefault();
      void sessaoAberta.descarregar();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      void sessaoAberta.descarregar();
    }
  });
  window.addEventListener("beforeunload", (evento) => {
    if (sessaoAberta.salvarAoSair()) {
      evento.preventDefault();
    }
  });
  window.addEventListener("focus", () => {
    void acoesCadernos.carregarCadernos().then(() => acoesNotas.recarregarNotas()).catch(() => {});
  });
}
