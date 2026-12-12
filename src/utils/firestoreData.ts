/**
 * Utilidades para dados destinados ao Firestore.
 *
 * O Firestore rejeita qualquer campo com valor `undefined`, inclusive
 * aninhado (ex.: `recurrence.endDate` de uma transação sem data final).
 * `stripUndefinedDeep` remove propriedades `undefined` em qualquer
 * profundidade antes da escrita, preservando `Date`, `Timestamp` e
 * outras instâncias de classe (só objetos planos e arrays são
 * percorridos).
 */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue;
      out[key] = stripUndefinedDeep(entry);
    }
    return out as T;
  }
  return value;
}

/**
 * Lança erro se houver qualquer `undefined` em profundidade, com o
 * caminho do campo — usado pelo batch em memória dos testes para
 * reproduzir a rejeição do Firestore e pegar regressões.
 */
export function assertNoUndefinedDeep(value: unknown, path = ""): void {
  if (value === undefined) {
    throw new Error(
      `Unsupported field value: undefined (found in field ${path || "<root>"})`
    );
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertNoUndefinedDeep(item, `${path}[${index}]`)
    );
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, entry] of Object.entries(value)) {
      assertNoUndefinedDeep(entry, path ? `${path}.${key}` : key);
    }
  }
}
