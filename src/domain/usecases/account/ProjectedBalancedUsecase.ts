// domain/usecases/transaction/ProjectedBalanceUsecase.ts
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";

export class ProjectedBalanceUsecase {
  async execute(
    allTransactions: ITransaction[] | null,
    currentBalance: number,
    year: number,
    month: number
  ): Promise<number> {
    if (!allTransactions) return currentBalance;

    const sign = (t: ITransaction) =>
      t.type === TransactionTypes.DEPOSIT ? 1 : -1;

    const isDueByNavigatedMonth = (dueDate: Date) => {
      const d = new Date(dueDate);
      return (
        d.getFullYear() < year ||
        (d.getFullYear() === year && d.getMonth() + 1 <= month)
      );
    };

    let pending = 0;

    for (const t of allTransactions) {
      if (t.type === TransactionTypes.TRANSFER) continue;
      // Compras no cartão só viram obrigação de conta quando a fatura é gerada/paga
      if (t.creditCardId) continue;

      if (t.kind === TransactionKind.SIMPLE) {
        for (const p of t.paymentHistory) {
          if (p.isPaid) continue;
          if (isDueByNavigatedMonth(p.dueDate)) {
            pending += sign(t) * p.amount;
          }
        }
      } else if (t.kind === TransactionKind.INSTALLMENT) {
        const excl = t.recurrence?.excludedInstallments ?? [];
        t.paymentHistory.forEach((p, idx) => {
          if (excl.includes(idx + 1)) return;
          if (p.isPaid) return;
          if (isDueByNavigatedMonth(p.dueDate)) {
            pending += sign(t) * p.amount;
          }
        });
      } else if (t.kind === TransactionKind.FIXED) {
        const startDate = new Date(t.dueDate);
        const endDate = t.recurrence?.endDate
          ? new Date(t.recurrence.endDate)
          : null;
        const excl = (t.recurrence?.excludedFixeds ?? []) as Array<{
          year: number;
          month: number;
        }>;

        let y = startDate.getFullYear();
        let m = startDate.getMonth() + 1;

        while (y < year || (y === year && m <= month)) {
          const occ = new Date(y, m - 1, startDate.getDate());
          if (endDate && occ > endDate) break;

          const isExcluded = excl.some((ef) => ef.year === y && ef.month === m);
          if (!isExcluded) {
            const payRecord = t.paymentHistory.find((p) => {
              const d = new Date(p.dueDate);
              return d.getFullYear() === y && d.getMonth() + 1 === m;
            });
            if (!(payRecord?.isPaid ?? false)) {
              pending += sign(t) * (payRecord?.amount ?? t.amount);
            }
          }

          m++;
          if (m > 12) {
            m = 1;
            y++;
          }
        }
      }
    }

    return currentBalance + pending;
  }
}
