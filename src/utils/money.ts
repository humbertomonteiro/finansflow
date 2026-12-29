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

/** Multiplica um valor por uma quantidade inteira, em centavos exatos. */
export function multiplyMoney(amount: number, count: number): number {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error("Quantidade inválida");
  }
  return fromCents(toCents(amount) * count);
}

/**
 * Máscara de digitação monetária: o usuário digita só números e a
 * casa decimal entra sozinha (12345 → "123,45"), com separador de
 * milhar pt-BR. Qualquer outro caractere é ignorado.
 */
export function maskMoneyInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 15);
  if (!digits) return "";
  const cents = digits.padStart(3, "0");
  const integer = cents.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${integer},${cents.slice(-2)}`;
}

/** Formata um valor em reais para o campo mascarado ("1.500,00"). */
export function formatMoneyInput(amount: number): string {
  return maskMoneyInput(String(toCents(amount)));
}

/** Lê o campo mascarado de volta em reais; vazio vira NaN. */
export function parseMoneyInput(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return NaN;
  return fromCents(Number(digits));
}

/**
 * Variantes com sinal, para campos de SALDO (conta pode estar
 * negativa): "-" no início é preservado na máscara e na leitura.
 * Sem isso, ajustar para -117,98 era impossível e o campo
 * rejeitava saldo negativo que a própria conta já tinha.
 */
export function maskSignedMoneyInput(raw: string): string {
  const negative = raw.trimStart().startsWith("-");
  const masked = maskMoneyInput(raw);
  if (!masked) return negative ? "-" : "";
  return negative ? `-${masked}` : masked;
}

export function formatSignedMoneyInput(amount: number): string {
  return maskSignedMoneyInput(
    `${amount < 0 ? "-" : ""}${Math.abs(toCents(amount))}`
  );
}

export function parseSignedMoneyInput(raw: string): number {
  const value = parseMoneyInput(raw);
  if (Number.isNaN(value)) return NaN;
  return raw.trimStart().startsWith("-") ? -value : value;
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
