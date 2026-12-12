/**
 * Convenção única de datas de vencimento: **data civil** (auditoria B11).
 *
 * Uma data de vencimento é um dia do calendário (ano/mês/dia), não um
 * instante. Ela é representada como `Date` à meia-noite **UTC** desse
 * dia — que é como os `<input type="date">` já parseiam
 * (`new Date("2026-12-12")` = meia-noite UTC) e como o Firestore grava
 * os `Timestamp`s existentes. Toda leitura de ano/mês/dia de um
 * vencimento usa os getters UTC, e toda construção de ocorrência usa
 * `Date.UTC` com clamp para o último dia do mês (B13). Assim o
 * casamento de meses não depende do fuso do navegador: meia-noite UTC
 * do dia 1º é 21h do dia anterior em UTC−3, mas continua sendo o dia
 * 1º na convenção civil.
 *
 * `paidAt` e `updatedAt` são instantes reais e não usam este módulo.
 */

export interface CivilDate {
  year: number;
  /** 1–12 */
  month: number;
  /** 1–31 */
  day: number;
}

/** Extrai a data civil de um `Date` de vencimento (getters UTC). */
export function civilFromDate(date: Date): CivilDate {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

/** Último dia do mês (28–31), com ano bissexto. */
export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Data de ocorrência de um vencimento mensal: `day` com clamp para o
 * último dia do mês (dia 31 em fevereiro → 28/29), à meia-noite UTC.
 */
export function occurrenceDate(year: number, month: number, day: number): Date {
  const clampedDay = Math.min(day, lastDayOfMonth(year, month));
  return new Date(Date.UTC(year, month - 1, clampedDay));
}

/** `true` se as duas datas civis caem no mesmo ano/mês. */
export function sameCivilMonth(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth()
  );
}

/** `true` se `date` está no ano/mês civil informado (mês 1–12). */
export function isInCivilMonth(date: Date, year: number, month: number): boolean {
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month;
}

/**
 * Soma `months` meses a uma data civil preservando o dia original com
 * clamp (31/01 + 1 mês → 28/02; +2 meses a partir da original → 31/03).
 * Sempre some a partir da data original do vencimento, nunca em cadeia.
 */
export function addCivilMonths(date: Date, months: number): Date {
  const { year, month, day } = civilFromDate(date);
  const total = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  return occurrenceDate(targetYear, targetMonth, day);
}

/**
 * Quantidade de meses civis entre `start` e `end`, inclusiva nos dois
 * extremos quando `end` alcança a ocorrência de `start` naquele mês
 * (fixa de 31/01 a 28/02 conta janeiro e fevereiro: a ocorrência de
 * fevereiro é 28/02 pelo clamp). Retorna 0 se `end` é anterior à
 * primeira ocorrência.
 */
export function civilMonthsBetween(start: Date, end: Date): number {
  const s = civilFromDate(start);
  const e = civilFromDate(end);
  let months = (e.year - s.year) * 12 + (e.month - s.month) + 1;
  if (months <= 0) return 0;
  const lastOccurrence = occurrenceDate(e.year, e.month, s.day);
  if (lastOccurrence.getTime() > end.getTime()) {
    months -= 1;
  }
  return Math.max(months, 0);
}

/** Data civil de hoje no fuso local do usuário, à meia-noite UTC. */
export function todayCivil(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  );
}

/** Comparação de datas civis: -1, 0 ou 1. */
export function compareCivil(a: Date, b: Date): number {
  const ca = civilFromDate(a);
  const cb = civilFromDate(b);
  if (ca.year !== cb.year) return ca.year < cb.year ? -1 : 1;
  if (ca.month !== cb.month) return ca.month < cb.month ? -1 : 1;
  if (ca.day !== cb.day) return ca.day < cb.day ? -1 : 1;
  return 0;
}

/** Nomes curtos dos meses em pt-BR (jan…dez), índice 0 = janeiro. */
export const MONTHS_SHORT_PT = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
] as const;

/** Nomes longos dos meses em pt-BR (janeiro…dezembro), índice 0 = janeiro. */
export const MONTHS_LONG_PT = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
] as const;

/**
 * Formata uma data civil para exibição em pt-BR sem deslocar o dia:
 * o `Date` civil (meia-noite UTC) é formatado com `timeZone: "UTC"`,
 * então o dia exibido é sempre o dia civil, em qualquer fuso local.
 * (Formatar sem timeZone mostraria o dia anterior em UTC−3.)
 */
export function formatCivilDate(
  date: Date,
  options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }
): string {
  return new Intl.DateTimeFormat("pt-BR", {
    ...options,
    timeZone: "UTC",
  }).format(date);
}

/** "dezembro/2026" — mês longo e ano da data civil. */
export function formatCivilMonthYear(date: Date): string {
  const { year, month } = civilFromDate(date);
  return `${MONTHS_LONG_PT[month - 1]}/${year}`;
}

/** "dez/26" — mês curto e ano de dois dígitos da data civil. */
export function formatCivilMonthShortYear(date: Date): string {
  const { year, month } = civilFromDate(date);
  return `${MONTHS_SHORT_PT[month - 1]}/${String(year).slice(2)}`;
}

/**
 * Converte "YYYY-MM-DD" (valor de `<input type="date">` e dos filtros
 * de dia) para a data civil correspondente (meia-noite UTC).
 */
export function parseCivilDateString(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** "YYYY-MM-DD" da data civil (valor para `<input type="date">`). */
export function civilDateString(date: Date): string {
  const { year, month, day } = civilFromDate(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * `Date` à meia-noite **local** do mesmo dia civil — para bibliotecas
 * que trabalham com datas locais (date-fns: agrupar por dia, "Hoje",
 * "Ontem", rótulos de dia da semana). Sem esta conversão, o `Date`
 * civil (meia-noite UTC) cai no dia anterior em UTC−3.
 */
export function toLocalDate(date: Date): Date {
  const { year, month, day } = civilFromDate(date);
  return new Date(year, month - 1, day);
}
