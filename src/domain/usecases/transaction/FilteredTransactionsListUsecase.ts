import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { civilFromDate, compareCivil, todayCivil } from "@/utils/civilDate";
import {
  expandOccurrencesBetween,
  findOccurrence,
  toOccurrenceTransaction,
} from "./occurrences";

export type TransactionFilter = "all" | "paid" | "unpaid" | "nearby" | "overdue";

/**
 * Listagem mensal/filtrada sobre a expansão única de ocorrências
 * (B18): "vence hoje" não é vencido (comparação por data civil,
 * estritamente anterior a hoje) e erros de validação propagam em
 * vez de virarem lista vazia silenciosa.
 */
export class FilteredTransactionsListUsecase {
  async execute(
    allTransactions: ITransaction[],
    filter: TransactionFilter = "all",
    year?: number,
    month?: number,
    today: Date = new Date()
  ): Promise<ITransaction[]> {
    if (year !== undefined || month !== undefined) {
      if (!year || !month || month < 1 || month > 12) {
        throw new Error("Mês inválido");
      }
      if (year < 2000) throw new Error("Ano inválido");

      const occurrences = allTransactions.flatMap((tx) => {
        const occurrence = findOccurrence(tx, year, month);
        return occurrence ? [toOccurrenceTransaction(occurrence)] : [];
      });
      return this.applyFilter(occurrences, filter, today);
    }

    if (filter === "overdue") {
      const now = civilFromDate(todayCivil(today));
      const occurrences = allTransactions.flatMap((tx) => {
        const start = civilFromDate(tx.dueDate);
        return expandOccurrencesBetween(
          tx,
          { year: start.year, month: start.month },
          { year: now.year, month: now.month }
        ).map(toOccurrenceTransaction);
      });
      return this.applyFilter(occurrences, filter, today);
    }

    return this.applyFilter(allTransactions, filter, today);
  }

  private applyFilter(
    transactions: ITransaction[],
    filter: TransactionFilter,
    today: Date
  ): ITransaction[] {
    const todayDate = todayCivil(today);
    const nearbyLimit = new Date(todayDate.getTime() + 5 * 24 * 60 * 60 * 1000);

    return transactions
      .filter((transaction) => {
        const isPaid = transaction.paymentHistory[0]?.isPaid ?? false;
        const due = transaction.dueDate;
        switch (filter) {
          case "paid":
            return isPaid;
          case "unpaid":
            return !isPaid;
          case "nearby":
            return (
              !isPaid &&
              compareCivil(due, todayDate) >= 0 &&
              compareCivil(due, nearbyLimit) <= 0
            );
          case "overdue":
            return !isPaid && compareCivil(due, todayDate) < 0;
          default:
            return true;
        }
      })
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  }
}
