// Coluna da direita: título, ferramentas, editor e pré-visualização da nota
// aberta.

import type { AcoesNotas } from "./acoes-notas.ts";
import { botaoIcone, elemento } from "./dom.ts";
import { criarEditorMarkdown } from "./editor-markdown.ts";
import type { EstadoDaTela } from "./estado.ts";
import { ICONE_LIXEIRA } from "./icones.ts";
import { type Loja, assinarFatia } from "./loja.ts";
import { MODOS, type ModoExibicao, guardarModo, modoGuardado } from "./modo-exibicao.ts";
import type { ConversorMarkdown } from "./previsualizacao.ts";
import { rotuloDoSalvamento } from "./rotulos.ts";
import type { SessaoDeEdicao } from "./sessao.ts";

const ESPERA_PREVISUALIZACAO_MS = 120;

export type DependenciasDoEditor = {
  loja: Loja<EstadoDaTela>;
  sessao: SessaoDeEdicao;
  acoes: AcoesNotas;
  converter: ConversorMarkdown;
};

/** Campo do título: Enter confirma, Esc desfaz, sair do campo renomeia. */
function montarTitulo({ loja, acoes }: DependenciasDoEditor): HTMLInputElement {
  const campo = elemento("input", {
    classe: "titulo-nota",
    atributos: { type: "text", "aria-label": "Título da nota", autocomplete: "off", spellcheck: "true" },
  });
  const tituloAtual = () => loja.obter().notaAberta?.titulo ?? "";
  campo.addEventListener("keydown", (evento) => {
    if (evento.key === "Enter") {
      evento.preventDefault();
      campo.blur();
    } else if (evento.key === "Escape") {
      campo.value = tituloAtual();
      campo.blur();
    }
  });
  campo.addEventListener("blur", async () => {
    if (campo.value.trim() === tituloAtual()) {
      campo.value = tituloAtual();
      return;
    }
    if (!(await acoes.renomearNotaAberta(campo.value))) {
      campo.value = tituloAtual();
    }
  });
  return campo;
}

/** Botões de modo; avisa quem precisa redesenhar quando o modo muda. */
function montarModos(corpo: HTMLElement, aoMudar: (modo: ModoExibicao) => void): HTMLElement {
  const grupo = elemento("div", { classe: "modos", atributos: { role: "group", "aria-label": "Modo de exibição" } });
  const botoes = MODOS.map(({ modo, texto }) =>
    elemento("button", { classe: "modo", texto, atributos: { type: "button", "data-modo": modo } }),
  );
  function aplicar(modo: ModoExibicao): void {
    corpo.dataset.modo = modo;
    for (const botao of botoes) {
      botao.setAttribute("aria-pressed", String(botao.dataset.modo === modo));
    }
    aoMudar(modo);
  }
  for (const botao of botoes) {
    botao.addEventListener("click", () => {
      const modo = botao.dataset.modo as ModoExibicao;
      guardarModo(modo);
      aplicar(modo);
    });
  }
  grupo.append(...botoes);
  aplicar(modoGuardado(window.innerWidth));
  return grupo;
}

/** Rótulo do salvamento; em conflito vira botão que reabre a pergunta. */
function montarSituacao({ loja, sessao }: DependenciasDoEditor): HTMLButtonElement {
  const situacao = elemento("button", {
    classe: "situacao-salvamento",
    atributos: { type: "button", "aria-live": "polite" },
    aoClicar: () => void sessao.resolverConflito(),
  });
  assinarFatia(
    loja,
    (estado) => [estado.salvamento, estado.erroDoSalvamento] as const,
    (estado) => {
      const rotulo = rotuloDoSalvamento(estado.salvamento, estado.erroDoSalvamento);
      situacao.textContent = rotulo.texto;
      // O texto pode ser cortado na tela; a dica mostra inteiro.
      situacao.title = rotulo.texto;
      situacao.dataset.tom = rotulo.tom;
      situacao.disabled = estado.salvamento !== "conflito";
    },
  );
  return situacao;
}

export function montarPainelEditor(painel: HTMLElement, dependencias: DependenciasDoEditor): void {
  const { loja, sessao, acoes, converter } = dependencias;
  const vazio = elemento("div", { classe: "editor-vazio" }, [elemento("p", { texto: "Escolha uma nota ou crie uma nova." })]);
  const areaEdicao = elemento("div", { classe: "area-edicao" });
  const previsualizacao = elemento("article", { classe: "area-previsualizacao markdown", atributos: { "aria-label": "Pré-visualização" } });
  const corpo = elemento("div", { classe: "corpo-editor" }, [areaEdicao, previsualizacao]);
  const titulo = montarTitulo(dependencias);

  let esperaDaPrevisualizacao: ReturnType<typeof setTimeout> | undefined;
  const mostraPrevisualizacao = () => corpo.dataset.modo !== "editar";
  const desenharPrevisualizacao = () => {
    previsualizacao.innerHTML = converter(editor.texto());
  };
  const editor = criarEditorMarkdown(areaEdicao, (texto) => {
    sessao.alterado(texto);
    if (mostraPrevisualizacao()) {
      clearTimeout(esperaDaPrevisualizacao);
      esperaDaPrevisualizacao = setTimeout(desenharPrevisualizacao, ESPERA_PREVISUALIZACAO_MS);
    }
  });
  const modos = montarModos(corpo, (modo) => {
    if (modo !== "editar") {
      desenharPrevisualizacao();
    }
  });

  const nota = elemento("div", { classe: "editor-nota" }, [
    elemento("header", { classe: "cabecalho-editor" }, [
      titulo,
      elemento("div", { classe: "ferramentas" }, [
        modos,
        montarSituacao(dependencias),
        botaoIcone(ICONE_LIXEIRA, "Excluir nota", () => void acoes.excluirNotaAberta()),
      ]),
    ]),
    corpo,
  ]);
  painel.append(vazio, nota);

  // Abrir outra nota troca o texto do editor; renomear só troca o título.
  let aberturaNoEditor: number | null = null;
  assinarFatia(
    loja,
    (estado) => [estado.notaAberta?.abertura, estado.notaAberta?.titulo] as const,
    (estado) => {
      const aberta = estado.notaAberta;
      vazio.hidden = aberta !== null;
      nota.hidden = aberta === null;
      if (aberta === null) {
        aberturaNoEditor = null;
        return;
      }
      if (document.activeElement !== titulo) {
        titulo.value = aberta.titulo;
      }
      if (aberta.abertura === aberturaNoEditor) {
        return;
      }
      aberturaNoEditor = aberta.abertura;
      editor.trocarTexto(aberta.conteudo);
      desenharPrevisualizacao();
      if (aberta.focarTitulo) {
        titulo.focus();
        titulo.select();
      } else {
        editor.focar();
      }
    },
  );
}
