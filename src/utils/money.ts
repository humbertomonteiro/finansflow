/**
 * Aritmética monetária em centavos inteiros (auditoria B14).
 *
 * O formato gravado continua sendo `number` em reais com duas casas
 * (compatível com todos os documentos existentes), mas toda operação
 * que soma, subtrai ou divide dinheiro passa por centavos inteiros e
 * arredonda nas fronteiras — nada de `33.333333333333336` persistido
 * nem soma de parcelas que não fecha o total.
 */

/** Converte reais (float) para centavos inteiros, arredondando. */
export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) {
    throw new Error("Valor monetário inválido");
  }
  return Math.round(amount * 100);
}

/** Converte centavos inteiros para reais com duas casas. */
export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) {
    throw new Error("Valor monetário inválido");
  }
  return Math.round(cents) / 100;
}

/** Arredonda um valor em reais para duas casas (via centavos). */
export function roundMoney(amount: number): number {
  return fromCents(toCents(amount));
}

/** Soma dois valores em reais sem erro de float. */
export function addMoney(a: number, b: number): number {
  return fromCents(toCents(a) + toCents(b));
}

/** Subtrai `b` de `a` em reais sem erro de float. */
export function subtractMoney(a: number, b: number): number {
  return fromCents(toCents(a) - toCents(b));
}

/** Soma uma lista de valores em reais sem erro de float. */
export function sumMoney(values: number[]): number {
  return fromCents(values.reduce((acc, value) => acc + toCents(value), 0));
}

/**
 * Divide um total em `count` parcelas cuja soma fecha exatamente o
 * total: todas iguais, com o resíduo de centavos na última parcela
 * (ex.: R$ 100,00 em 3× → 33,33 / 33,33 / 33,34).
 */
export function splitAmount(total: number, count: number): number[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error("Número de parcelas inválido");
  }
  const totalCents = toCents(total);
  const base = Math.floor(totalCents / count);
  const parts = Array.from({ length: count }, () => base);
  parts[count - 1] += totalCents - base * count;
  return parts.map(fromCents);
}
