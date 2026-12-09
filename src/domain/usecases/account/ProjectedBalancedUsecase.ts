import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { CardInvoiceResolver } from "@/utils/cardInvoices";

interface Occurrence {
  date: Date;
  amount: number;
  isPaid: boolean;
}

const monthIdx = (year: number, month1: number) => year * 12 + (month1 - 1);
const monthIdxOf = (d: Date) => monthIdx(d.getFullYear(), d.getMonth() + 1);

export class ProjectedBalanceUsecase {
  /**
   * Saldo projetado ao fim do mês navegado:
   * - mês passado: saldo atual (o que já foi resolvido está nele);
   * - mês atual ou futuro: saldo atual + tudo o que ainda NÃO foi resolvido
   *   até o fim do mês navegado (acumula conforme avança os meses).
   * Compras no cartão entram pela fatura, no mês do vencimento.
   */
  async execute(
    allTransactions: ITransaction[] | null,
    currentBalance: number,
    year: number,
    month: number,
    cardInvoices?: CardInvoiceResolver
  ): Promise<number> {
    if (!allTransactions) return currentBalance;

    const now = new Date();
    const currentIdx = monthIdx(now.getFullYear(), now.getMonth() + 1);
    const targetIdx = monthIdx(year, month);

    if (targetIdx < currentIdx) return currentBalance;

    let pending = 0;

    for (const t of allTransactions) {
      if (t.type === TransactionTypes.TRANSFER) continue;
      // "Fatura X" é a liquidação do cartão: a fatura já é calculada pelas compras
      if (cardInvoices?.isInvoicePayment(t)) continue;

      const isCard = !!t.creditCardId;
      if (isCard && (!cardInvoices || t.type !== TransactionTypes.WITHDRAW)) {
        continue;
      }

      const sign = t.type === TransactionTypes.DEPOSIT ? 1 : -1;

      for (const occ of this.expand(t, targetIdx)) {
        if (occ.isPaid) continue; // já refletido no saldo atual

        if (isCard) {
          const cycle = cardInvoices!.getUnsettledCycle(
            t.creditCardId!,
            occ.date
          );
          // Fatura já paga/antiga, ou que só vence depois do mês navegado
          if (!cycle || monthIdxOf(cycle.dueDate) > targetIdx) continue;
        }

        pending += sign * occ.amount;
      }
    }

    return currentBalance + pending;
  }

  /** Ocorrências da transação até o fim do mês navegado (inclusive). */
  private expand(t: ITransaction, uptoIdx: number): Occurrence[] {
    const out: Occurrence[] = [];
    const inRange = (d: Date) => monthIdxOf(d) <= uptoIdx;

    if (t.kind === TransactionKind.SIMPLE) {
      for (const p of t.paymentHistory) {
        const d = new Date(p.dueDate);
        if (inRange(d))
          out.push({ date: d, amount: p.amount, isPaid: p.isPaid });
      }
    } else if (t.kind === TransactionKind.INSTALLMENT) {
      const excluded = t.recurrence?.excludedInstallments ?? [];
      const endDate = t.recurrence?.endDate
        ? new Date(t.recurrence.endDate)
        : null;

      t.paymentHistory.forEach((p, idx) => {
        if (excluded.includes(idx + 1)) return;
        const d = new Date(p.dueDate);
        if (endDate && d > endDate) return;
        if (inRange(d))
          out.push({ date: d, amount: p.amount, isPaid: p.isPaid });
      });
    } else if (t.kind === TransactionKind.FIXED) {
      const start = new Date(t.dueDate);
      const endDate = t.recurrence?.endDate
        ? new Date(t.recurrence.endDate)
        : null;
      const excluded = (t.recurrence?.excludedFixeds ?? []) as Array<{
        year: number;
        month: number;
      }>;

      let y = start.getFullYear();
      let m = start.getMonth() + 1;

      while (monthIdx(y, m) <= uptoIdx) {
        const occDate = new Date(y, m - 1, start.getDate());
        if (endDate && occDate > endDate) break;

        if (!excluded.some((ef) => ef.year === y && ef.month === m)) {
          const rec = t.paymentHistory.find((p) => {
            const d = new Date(p.dueDate);
            return d.getFullYear() === y && d.getMonth() + 1 === m;
          });
          out.push({
            date: occDate,
            amount: rec?.amount ?? t.amount,
            isPaid: rec?.isPaid ?? false,
          });
        }

        m++;
        if (m > 12) {
          m = 1;
          y++;
        }
      }
    }

    return out;
  }
}
