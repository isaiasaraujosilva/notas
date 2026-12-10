// Diálogos modais com <dialog> nativo: pedir um nome, confirmar, escolher
// entre opções e avisar. Esc sempre cancela.

import { mensagemDoErro } from "./api.ts";
import { elemento } from "./dom.ts";

export type OpcoesPedirTexto = {
  titulo: string;
  rotulo: string;
  valorInicial?: string;
  textoBotao: string;
  /** Usa o texto; se lançar, a mensagem aparece no diálogo, que fica aberto. */
  confirmar: (texto: string) => Promise<void>;
};

export type OpcoesConfirmar = {
  titulo: string;
  mensagem: string;
  textoBotao: string;
  perigoso?: boolean;
};

export type Opcao<Valor extends string> = { valor: Valor; texto: string; principal?: boolean; perigoso?: boolean };

function classeDaOpcao(opcao: { principal?: boolean; perigoso?: boolean }): string {
  if (opcao.perigoso) {
    return "botao botao-perigoso";
  }
  return opcao.principal ? "botao botao-principal" : "botao";
}

export type Dialogos = {
  /** true se o texto foi aceito por `confirmar`; false se cancelou. */
  pedirTexto(opcoes: OpcoesPedirTexto): Promise<boolean>;
  confirmar(opcoes: OpcoesConfirmar): Promise<boolean>;
  /** Valor da opção escolhida, ou null se cancelou. */
  escolher<Valor extends string>(titulo: string, mensagem: string, opcoes: Opcao<Valor>[]): Promise<Valor | null>;
  avisar(titulo: string, mensagem: string): Promise<void>;
};

/** Abre um <dialog> e resolve com o valor de quem o fechar (Esc = cancelado). */
function abrirDialogo<Resultado>(
  montar: (fechar: (resultado: Resultado) => void) => Node[],
  cancelado: Resultado,
): Promise<Resultado> {
  return new Promise((resolver) => {
    const dialogo = elemento("dialog", { classe: "dialogo" });
    let resultado = cancelado;
    const fechar = (valor: Resultado) => {
      resultado = valor;
      dialogo.close();
    };
    dialogo.append(...montar(fechar));
    dialogo.addEventListener("close", () => {
      dialogo.remove();
      resolver(resultado);
    });
    document.body.append(dialogo);
    dialogo.showModal();
  });
}

function botao(texto: string, classe: string, aoClicar: () => void): HTMLButtonElement {
  return elemento("button", { classe, texto, atributos: { type: "button" }, aoClicar });
}

function pedirTexto(opcoes: OpcoesPedirTexto): Promise<boolean> {
  return abrirDialogo<boolean>((fechar) => {
    const campo = elemento("input", {
      classe: "campo",
      atributos: { type: "text", value: opcoes.valorInicial ?? "", "aria-label": opcoes.rotulo, autocomplete: "off" },
    });
    const erro = elemento("p", { classe: "dialogo-erro", atributos: { role: "alert" } });
    const confirmar = elemento("button", { classe: "botao botao-principal", texto: opcoes.textoBotao, atributos: { type: "submit" } });
    const formulario = elemento("form", { classe: "dialogo-formulario" }, [
      elemento("h2", { texto: opcoes.titulo }),
      elemento("label", { classe: "rotulo", texto: opcoes.rotulo }, [campo]),
      erro,
      elemento("div", { classe: "dialogo-botoes" }, [botao("Cancelar", "botao", () => fechar(false)), confirmar]),
    ]);
    formulario.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      confirmar.disabled = true;
      erro.textContent = "";
      try {
        await opcoes.confirmar(campo.value);
        fechar(true);
      } catch (falha) {
        erro.textContent = mensagemDoErro(falha);
        confirmar.disabled = false;
        campo.focus();
      }
    });
    queueMicrotask(() => {
      campo.focus();
      campo.select();
    });
    return [formulario];
  }, false);
}

function confirmar(opcoes: OpcoesConfirmar): Promise<boolean> {
  return abrirDialogo<boolean>(
    (fechar) => [
      elemento("h2", { texto: opcoes.titulo }),
      elemento("p", { classe: "dialogo-mensagem", texto: opcoes.mensagem }),
      elemento("div", { classe: "dialogo-botoes" }, [
        botao("Cancelar", "botao", () => fechar(false)),
        botao(opcoes.textoBotao, opcoes.perigoso ? "botao botao-perigoso" : "botao botao-principal", () => fechar(true)),
      ]),
    ],
    false,
  );
}

/**
 * O foco começa no título, não num botão: a pergunta pode abrir enquanto a
 * pessoa ainda digita, e um Espaço ou Enter não pode escolher por ela. Tab
 * leva aos botões; Esc cancela.
 */
function escolher<Valor extends string>(titulo: string, mensagem: string, opcoes: Opcao<Valor>[]): Promise<Valor | null> {
  return abrirDialogo<Valor | null>(
    (fechar) => [
      elemento("h2", { texto: titulo, atributos: { tabindex: "-1", autofocus: "" } }),
      elemento("p", { classe: "dialogo-mensagem", texto: mensagem }),
      elemento(
        "div",
        { classe: "dialogo-botoes" },
        opcoes.map((opcao) => botao(opcao.texto, classeDaOpcao(opcao), () => fechar(opcao.valor))),
      ),
    ],
    null,
  );
}

function avisar(titulo: string, mensagem: string): Promise<void> {
  return abrirDialogo<void>(
    (fechar) => [
      elemento("h2", { texto: titulo }),
      elemento("p", { classe: "dialogo-mensagem", texto: mensagem }),
      elemento("div", { classe: "dialogo-botoes" }, [botao("Entendi", "botao botao-principal", () => fechar())]),
    ],
    undefined,
  );
}

export function criarDialogos(): Dialogos {
  return { pedirTexto, confirmar, escolher, avisar };
}
