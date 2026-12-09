import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";

export interface AnnualMetrics {
  labels: string[];
  revenues: number[];
  expenses: number[];
}

export class AnnualMetricsUsecase {
  async execute(
    transactions: ITransaction[] | null,
    year: number
  ): Promise<AnnualMetrics> {
    if (!transactions) {
      return {
        labels: [],
        revenues: [],
        expenses: [],
      };
    }

    const monthlyRevenues = new Array(12).fill(0);
    const monthlyExpenses = new Array(12).fill(0);

    const monthNames = [
      "Jan",
      "Fev",
      "Mar",
      "Abr",
      "Mai",
      "Jun",
      "Jul",
      "Ago",
      "Set",
      "Out",
      "Nov",
      "Dez",
    ];

    for (const transaction of transactions) {
      if (transaction.type === TransactionTypes.TRANSFER) continue;

      const isDeposit = transaction.type === TransactionTypes.DEPOSIT;
      const isExpense =
        transaction.type === TransactionTypes.WITHDRAW &&
        (!!transaction.categoryId || !!transaction.creditCardId);
      if (!isDeposit && !isExpense) continue;

      if (transaction.kind === TransactionKind.FIXED) {
        // Para FIXED, itera mês a mês do ano — igual ao projectedBalance e AnnualProjectionSection.
        // Transações sem data final têm meses virtuais (não em paymentHistory) que usam
        // transaction.amount. Iterar paymentHistory diretamente perderia esses meses.
        const start = new Date(transaction.dueDate);
        const end = transaction.recurrence?.endDate
          ? new Date(transaction.recurrence.endDate)
          : null;
        const excludedFixeds = (transaction.recurrence?.excludedFixeds ??
          []) as Array<{
          year: number;
          month: number;
        }>;

        for (let m = 1; m <= 12; m++) {
          const occ = new Date(year, m - 1, start.getDate());
          if (occ < new Date(start.getFullYear(), start.getMonth(), 1))
            continue;
          if (end && occ > end) continue;
          if (excludedFixeds.some((ef) => ef.year === year && ef.month === m))
            continue;

          const pay = transaction.paymentHistory.find((p) => {
            const d = new Date(p.dueDate);
            return d.getFullYear() === year && d.getMonth() + 1 === m;
          });

          const amount = pay?.amount ?? transaction.amount;
          if (isDeposit) monthlyRevenues[m - 1] += amount;
          else monthlyExpenses[m - 1] += amount;
        }
      } else {
        // SIMPLE e INSTALLMENT: itera paymentHistory normalmente
        for (const payment of transaction.paymentHistory) {
          if (new Date(payment.dueDate).getFullYear() !== year) continue;
          const monthIndex = new Date(payment.dueDate).getMonth();
          if (isDeposit) monthlyRevenues[monthIndex] += payment.amount;
          else monthlyExpenses[monthIndex] += payment.amount;
        }
      }
    }

    return {
      labels: monthNames,
      revenues: monthlyRevenues,
      expenses: monthlyExpenses,
    };
  }
}
