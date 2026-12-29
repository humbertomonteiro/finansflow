import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { CardInvoiceResolver } from "@/utils/cardInvoices";
import { civilFromDate } from "@/utils/civilDate";
import { expandOccurrencesBetween } from "@/domain/usecases/transaction/occurrences";
import { addMoney, subtractMoney } from "@/utils/money";
import { isSystemTransaction } from "@/domain/usecases/transaction/systemKind";

const monthIdx = (year: number, month1: number) => year * 12 + (month1 - 1);

/**
 * Saldo projetado ao fim do mês navegado (B24):
 * - mês passado: saldo atual;
 * - mês atual/futuro: saldo atual + pendências até o fim do mês.
 * Para cartão, quem decide é o CICLO: entra o `remaining` de cada
 * ciclo com vencimento até o mês navegado — nunca o `isPaid` da
 * compra individual (antes, compra marcada paga num ciclo em aberto
 * sumia da projeção e ciclo parcialmente pago contava integral).
 */
export class ProjectedBalanceUsecase {
  async execute(
    allTransactions: ITransaction[] | null,
    currentBalance: number,
    year: number,
    month: number,
    cardInvoices?: CardInvoiceResolver,
    today: Date = new Date()
  ): Promise<number> {
    if (!allTransactions) return currentBalance;

    const now = civilFromDate(today);
    const currentIdx = monthIdx(now.year, now.month);
    const targetIdx = monthIdx(year, month);
    if (targetIdx < currentIdx) return currentBalance;

    let pending = 0;
    const cardIds = new Set<string>();

    for (const t of allTransactions) {
      if (t.type === TransactionTypes.TRANSFER) continue;
      if (isSystemTransaction(t)) continue;
      if (cardInvoices?.isInvoicePayment(t)) continue;

      if (t.creditCardId) {
        if (t.type === TransactionTypes.WITHDRAW) cardIds.add(t.creditCardId);
        continue;
      }

      const sign = t.type === TransactionTypes.DEPOSIT ? 1 : -1;
      const start = civilFromDate(t.dueDate);
      const occurrences = expandOccurrencesBetween(
        t,
        { year: start.year, month: start.month },
        { year, month }
      );
      for (const occ of occurrences) {
        if (occ.isPaid) continue;
        pending = sign > 0
          ? addMoney(pending, occ.amount)
          : subtractMoney(pending, occ.amount);
      }
    }

    if (cardInvoices) {
      for (const cardId of cardIds) {
        for (const cycle of cardInvoices.listCycles(cardId)) {
          if (cycle.remaining <= 0) continue;
          const due = civilFromDate(cycle.dueDate);
          if (monthIdx(due.year, due.month) > targetIdx) continue;
          pending = subtractMoney(pending, cycle.remaining);
        }
      }
    }

    return addMoney(currentBalance, pending);
  }
}
