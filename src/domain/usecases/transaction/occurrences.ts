import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { IPaymentHistory } from "@/domain/interfaces/transaction/IPaymentHistory";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import {
  civilFromDate,
  compareCivil,
  isInCivilMonth,
  occurrenceDate,
} from "@/utils/civilDate";
import { roundMoney } from "@/utils/money";

/**
 * Expansão única de ocorrências (B11/B13/B15/B16/B21).
 *
 * Toda leitura mensal/anual de transações — listagem, métricas,
 * projeção, gráfico anual, gastos por categoria e validação do
 * Payer — passa por aqui, com a mesma convenção de data civil e o
 * mesmo clamp de dia. Antes, cada usecase expandia do seu jeito
 * (misturando UTC e horário local, ignorando exclusões ou gerando
 * ocorrências antes do início), e os números divergiam entre telas.
 */
export interface Occurrence {
  transaction: ITransaction;
  /** Registro de pagamento da ocorrência (virtual quando não gravado). */
  entry: IPaymentHistory;
  /** Índice em paymentHistory, ou -1 para ocorrência virtual de fixa. */
  entryIndex: number;
  dueDate: Date;
  amount: number;
  isPaid: boolean;
  installmentNumber?: number;
  isVirtual: boolean;
}

function isExcludedInstallment(tx: ITransaction, index: number): boolean {
  return (tx.recurrence?.excludedInstallments ?? []).includes(index + 1);
}

function isExcludedFixed(tx: ITransaction, year: number, month: number): boolean {
  return (tx.recurrence?.excludedFixeds ?? []).some(
    (ef) => ef.year === year && ef.month === month
  );
}

function afterEndDate(tx: ITransaction, date: Date): boolean {
  const end = tx.recurrence?.endDate;
  return end !== undefined && compareCivil(date, end) > 0;
}

function entryForCivilMonth(
  tx: ITransaction,
  year: number,
  month: number
): { entry: IPaymentHistory; index: number } | null {
  const index = tx.paymentHistory.findIndex((p) =>
    isInCivilMonth(p.dueDate, year, month)
  );
  return index === -1 ? null : { entry: tx.paymentHistory[index], index };
}

/**
 * Ocorrência da transação num mês civil, ou null quando o mês está
 * fora do escopo (antes do início, depois do fim, excluído ou sem
 * parcela correspondente). Para FIXED dentro do escopo sem registro
 * gravado, devolve a ocorrência virtual (não paga).
 */
export function findOccurrence(
  tx: ITransaction,
  year: number,
  month: number
): Occurrence | null {
  if (tx.kind === TransactionKind.SIMPLE) {
    if (!isInCivilMonth(tx.dueDate, year, month)) return null;
    const entry = tx.paymentHistory[0] ?? {
      isPaid: false,
      dueDate: tx.dueDate,
      paidAt: null,
      amount: tx.amount,
    };
    return {
      transaction: tx,
      entry,
      entryIndex: tx.paymentHistory.length > 0 ? 0 : -1,
      dueDate: entry.dueDate,
      amount: roundMoney(entry.amount),
      isPaid: entry.isPaid,
      isVirtual: tx.paymentHistory.length === 0,
    };
  }

  if (tx.kind === TransactionKind.INSTALLMENT) {
    const found = entryForCivilMonth(tx, year, month);
    if (!found) return null;
    if (isExcludedInstallment(tx, found.index)) return null;
    if (afterEndDate(tx, found.entry.dueDate)) return null;
    return {
      transaction: tx,
      entry: found.entry,
      entryIndex: found.index,
      dueDate: found.entry.dueDate,
      amount: roundMoney(found.entry.amount),
      isPaid: found.entry.isPaid,
      installmentNumber: found.index + 1,
      isVirtual: false,
    };
  }

  // FIXED
  const start = civilFromDate(tx.dueDate);
  const occDate = occurrenceDate(year, month, start.day);
  if (compareCivil(occDate, tx.dueDate) < 0) return null;
  if (afterEndDate(tx, occDate)) return null;
  if (isExcludedFixed(tx, year, month)) return null;

  const found = entryForCivilMonth(tx, year, month);
  if (found) {
    return {
      transaction: tx,
      entry: found.entry,
      entryIndex: found.index,
      dueDate: found.entry.dueDate,
      amount: roundMoney(found.entry.amount),
      isPaid: found.entry.isPaid,
      isVirtual: false,
    };
  }
  return {
    transaction: tx,
    entry: {
      isPaid: false,
      dueDate: occDate,
      paidAt: null,
      amount: tx.amount,
    },
    entryIndex: -1,
    dueDate: occDate,
    amount: roundMoney(tx.amount),
    isPaid: false,
    isVirtual: true,
  };
}

/** Ocorrências da transação num intervalo de meses civis (inclusivo). */
export function expandOccurrencesBetween(
  tx: ITransaction,
  from: { year: number; month: number },
  to: { year: number; month: number }
): Occurrence[] {
  const occurrences: Occurrence[] = [];
  let { year, month } = from;
  while (year < to.year || (year === to.year && month <= to.month)) {
    const occurrence = findOccurrence(tx, year, month);
    if (occurrence) occurrences.push(occurrence);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return occurrences;
}

/**
 * Representação de exibição de uma ocorrência: a transação com
 * `amount`/`dueDate` da ocorrência e `paymentHistory` reduzido ao
 * registro do mês (contrato que a UI e as métricas já consumiam).
 */
export function toOccurrenceTransaction(
  occurrence: Occurrence
): ITransaction & { installmentsNumber?: number } {
  return {
    ...occurrence.transaction,
    amount: occurrence.amount,
    dueDate: occurrence.dueDate,
    paymentHistory: [occurrence.entry],
    ...(occurrence.installmentNumber !== undefined
      ? { installmentsNumber: occurrence.installmentNumber }
      : {}),
  };
}
