// Datas como a lista de notas e a barra do Drive mostram: "hoje, 14:32",
// "ontem, 09:10", "3 de dez." e, de outro ano, "3 de dez. de 2025".

/** Dia civil (ano-mês-dia) de um instante no fuso dado. */
function diaNoFuso(instante: Date, fuso: string | undefined): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    instante,
  );
}

function horaNoFuso(instante: Date, fuso: string | undefined): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" }).format(instante);
}

/**
 * Data relativa e curta. `fuso` existe para os testes; na tela fica o do
 * computador.
 */
export function formatarDataCurta(iso: string, agora: Date, fuso?: string): string {
  const instante = new Date(iso);
  const dia = diaNoFuso(instante, fuso);
  if (dia === diaNoFuso(agora, fuso)) {
    return `hoje, ${horaNoFuso(instante, fuso)}`;
  }
  const ontem = new Date(agora.getTime() - 24 * 60 * 60 * 1000);
  if (dia === diaNoFuso(ontem, fuso)) {
    return `ontem, ${horaNoFuso(instante, fuso)}`;
  }
  const mesmoAno = dia.slice(0, 4) === diaNoFuso(agora, fuso).slice(0, 4);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: fuso,
    day: "numeric",
    month: "short",
    ...(mesmoAno ? {} : { year: "numeric" }),
  }).format(instante);
}

/** "às 14:32" hoje; "em 3 de dez., 14:32" em outro dia. */
export function formatarMomento(iso: string, agora: Date, fuso?: string): string {
  const instante = new Date(iso);
  if (diaNoFuso(instante, fuso) === diaNoFuso(agora, fuso)) {
    return `às ${horaNoFuso(instante, fuso)}`;
  }
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, day: "numeric", month: "short" }).format(instante);
  return `em ${dia}, ${horaNoFuso(instante, fuso)}`;
}
