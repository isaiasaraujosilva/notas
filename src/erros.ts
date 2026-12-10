import type { CodigoErro } from "./tipos.ts";

/**
 * Erro esperado de uma operação com cadernos ou notas. A mensagem é escrita
 * para o usuário e vai direto para a tela.
 */
export class ErroNotas extends Error {
  readonly codigo: CodigoErro;
  /** Só em conflito de versão: a versão que está no disco agora. */
  readonly versaoAtual?: string;

  constructor(codigo: CodigoErro, mensagem: string, versaoAtual?: string) {
    super(mensagem);
    this.name = "ErroNotas";
    this.codigo = codigo;
    this.versaoAtual = versaoAtual;
  }
}
