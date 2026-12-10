// Editor de Markdown com CodeMirror 6: realce de sintaxe, quebra de linha,
// desfazer por nota e Enter que continua listas.

import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, drawSelection, keymap, placeholder } from "@codemirror/view";
import { tags } from "@lezer/highlight";

export type EditorMarkdown = {
  /** Troca o texto inteiro e zera o desfazer (outra nota foi aberta). */
  trocarTexto(texto: string): void;
  texto(): string;
  focar(): void;
};

const REALCE = HighlightStyle.define([
  { tag: tags.heading1, fontSize: "1.45em", fontWeight: "700" },
  { tag: tags.heading2, fontSize: "1.25em", fontWeight: "700" },
  { tag: tags.heading3, fontSize: "1.1em", fontWeight: "700" },
  { tag: [tags.heading4, tags.heading5, tags.heading6], fontWeight: "700" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.url], color: "var(--cor-destaque)" },
  { tag: tags.monospace, fontFamily: "var(--fonte-codigo)", color: "var(--cor-codigo)" },
  { tag: tags.quote, color: "var(--cor-texto-suave)", fontStyle: "italic" },
  { tag: [tags.processingInstruction, tags.contentSeparator, tags.meta], color: "var(--cor-texto-suave)" },
]);

const TEMA = EditorView.theme({
  "&": { height: "100%", fontSize: "15px", backgroundColor: "transparent", color: "var(--cor-texto)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--fonte-editor)", lineHeight: "1.65", padding: "18px 0" },
  ".cm-content": { padding: "0 28px", caretColor: "var(--cor-destaque)", maxWidth: "52rem" },
  ".cm-cursor": { borderLeftColor: "var(--cor-destaque)", borderLeftWidth: "2px" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--cor-selecao) !important",
  },
  ".cm-placeholder": { color: "var(--cor-texto-suave)" },
});

export function criarEditorMarkdown(pai: HTMLElement, aoMudar: (texto: string) => void): EditorMarkdown {
  const extensoes: Extension[] = [
    history(),
    drawSelection(),
    EditorView.lineWrapping,
    markdown({ base: markdownLanguage }),
    syntaxHighlighting(REALCE),
    keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
    placeholder("Escreva em Markdown…  # título, **negrito**, - lista, [link](https://…)"),
    TEMA,
    EditorView.contentAttributes.of({ "aria-label": "Texto da nota", spellcheck: "true", lang: "pt-BR" }),
    EditorView.updateListener.of((atualizacao) => {
      if (atualizacao.docChanged) {
        aoMudar(atualizacao.state.doc.toString());
      }
    }),
  ];
  const visao = new EditorView({ parent: pai, state: EditorState.create({ doc: "", extensions: extensoes }) });

  return {
    trocarTexto(texto) {
      visao.setState(EditorState.create({ doc: texto, extensions: extensoes }));
    },
    texto: () => visao.state.doc.toString(),
    focar: () => visao.focus(),
  };
}
