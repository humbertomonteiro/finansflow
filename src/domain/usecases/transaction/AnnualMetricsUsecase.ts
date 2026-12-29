import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { CardInvoiceResolver } from "@/utils/cardInvoices";
import { expandOccurrencesBetween } from "./occurrences";
import { addMoney } from "@/utils/money";
import { isSystemTransaction } from "./systemKind";

export interface AnnualMetrics {
  labels: string[];
  revenues: number[];
  expenses: number[];
}

const MONTH_NAMES = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

/**
 * Totais mensais do ano pela expansão única de ocorrências (B16):
 * parcelas excluídas/encerradas e meses fora do escopo não entram
 * mais no gráfico (antes todo o paymentHistory do ano era somado).
 */
export class AnnualMetricsUsecase {
  async execute(
    transactions: ITransaction[] | null,
    year: number,
    cardInvoices?: CardInvoiceResolver
  ): Promise<AnnualMetrics> {
    const monthlyRevenues = new Array(12).fill(0);
    const monthlyExpenses = new Array(12).fill(0);
    if (!transactions) {
      return { labels: MONTH_NAMES, revenues: monthlyRevenues, expenses: monthlyExpenses };
    }

    for (const transaction of transactions) {
      if (transaction.type === TransactionTypes.TRANSFER) continue;
      if (isSystemTransaction(transaction)) continue;
      if (cardInvoices?.isInvoicePayment(transaction)) continue;

      const isDeposit = transaction.type === TransactionTypes.DEPOSIT;
      const isExpense =
        transaction.type === TransactionTypes.WITHDRAW &&
        (!!transaction.categoryId || !!transaction.creditCardId);
      if (!isDeposit && !isExpense) continue;

      const occurrences = expandOccurrencesBetween(
        transaction,
        { year, month: 1 },
        { year, month: 12 }
      );
      for (const occurrence of occurrences) {
        const monthIndex = occurrence.dueDate.getUTCMonth();
        if (isDeposit) {
          monthlyRevenues[monthIndex] = addMoney(
            monthlyRevenues[monthIndex],
            occurrence.amount
          );
        } else {
          monthlyExpenses[monthIndex] = addMoney(
            monthlyExpenses[monthIndex],
            occurrence.amount
          );
        }
      }
    }

    return {
      labels: MONTH_NAMES,
      revenues: monthlyRevenues,
      expenses: monthlyExpenses,
    };
  }
}
