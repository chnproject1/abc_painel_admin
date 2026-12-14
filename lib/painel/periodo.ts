import type { DataPedido, Regiao } from "./pedidos";

export const periodos = {
  hoje: "Hoje", ontem: "Ontem", semana: "Últimos 7 dias", geral: "Geral", intervalo: "Personalizado",
} as const;
export type Periodo = keyof typeof periodos;
// A equipe trabalha pelo relógio de Brasília, inclusive na operação ES.
const brasilia = { fuso: "America/Sao_Paulo", cidade: "Brasília" } as const;
export const fusos = { es: brasilia.fuso, br: brasilia.fuso };
export const cidades = { es: brasilia.cidade, br: brasilia.cidade };

const formatoCurto = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: brasilia.fuso,
});
const formatoCompleto = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: brasilia.fuso,
});
const formatoDia = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: brasilia.fuso });

function formatar(d: DataPedido | undefined, formato: Intl.DateTimeFormat) {
  if (!d) return "";
  const data = new Date(d);
  return Number.isFinite(data.getTime()) ? formato.format(data) : "";
}
export const dataHora = (d?: DataPedido) => formatar(d, formatoCurto).replace(",", " ·");
export const dataHoraCompleta = (d?: DataPedido) => formatar(d, formatoCompleto);
export const dataPainel = (d?: DataPedido) => formatar(d, formatoDia);

function local(data: Date, regiao: Regiao) {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: fusos[regiao], year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(data);
  const campos = Object.fromEntries(partes.map(p => [p.type, p.value]));
  return `${campos.year}-${campos.month}-${campos.day}T${campos.hour}:${campos.minute}`;
}

export function hoje(regiao: Regiao, agora = new Date()) {
  return local(agora, regiao).slice(0, 10);
}

function somarDias(data: string, dias: number) {
  const d = new Date(data + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

// Converte a hora civil do filtro em instante, independentemente do fuso do servidor.
function instante(input: string, regiao: Regiao) {
  const alvo = Date.parse(input + ":00Z");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input) || !Number.isFinite(alvo)) throw new Error("Data inválida.");
  let ms = alvo;
  for (let i = 0; i < 3; i++) {
    const civil = local(new Date(ms), regiao);
    if (civil === input) return new Date(ms);
    ms += alvo - Date.parse(civil + ":00Z");
  }
  throw new Error("Confira a data e a hora no fuso da operação.");
}

export function intervalo(regiao: Regiao, periodo: Periodo, desde: string, ate: string, agora = new Date()) {
  if (periodo === "geral") return {};
  if (periodo === "intervalo") {
    if (!desde && !ate) throw new Error("Escolha pelo menos uma data.");
    const gte = desde ? instante(desde.length === 10 ? desde + "T00:00" : desde, regiao) : undefined;
    const ultimo = ate ? instante(ate.length === 10 ? ate + "T23:59" : ate, regiao) : undefined;
    const lt = ultimo ? new Date(ultimo.getTime() + 60000) : undefined;
    if (gte && lt && gte >= lt) throw new Error("O início precisa vir antes do fim.");
    return { gte, lt };
  }
  const dia = hoje(regiao, agora);
  const primeiro = somarDias(dia, periodo === "semana" ? -6 : periodo === "ontem" ? -1 : 0);
  const depois = somarDias(dia, periodo === "ontem" ? 0 : 1);
  return { gte: instante(primeiro + "T00:00", regiao), lt: instante(depois + "T00:00", regiao) };
}
