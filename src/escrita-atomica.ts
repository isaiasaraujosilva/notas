import { randomBytes } from "node:crypto";
import { open, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

/**
 * Grava o arquivo inteiro de uma vez: escreve num temporário oculto na mesma
 * pasta, força para o disco e renomeia por cima. Se a energia cair no meio, ou
 * fica a versão antiga ou a nova, nunca um arquivo pela metade. O temporário
 * começa com ponto, então a sincronização não o leva para o Drive, e tem nome
 * curto: uma nota com nome perto do limite de 255 bytes ainda cabe.
 */
export async function gravarAtomicamente(caminho: string, conteudo: string): Promise<void> {
  const temporario = join(dirname(caminho), `.gravando-${randomBytes(6).toString("hex")}.tmp`);
  try {
    const arquivo = await open(temporario, "wx", 0o644);
    try {
      await arquivo.writeFile(conteudo, "utf8");
      await arquivo.sync();
    } finally {
      await arquivo.close();
    }
    await rename(temporario, caminho);
  } catch (erro) {
    await rm(temporario, { force: true });
    throw erro;
  }
}
