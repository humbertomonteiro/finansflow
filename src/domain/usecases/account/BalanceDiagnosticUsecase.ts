import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { IAccount } from "@/domain/interfaces/account/IAccount";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { addMoney, subtractMoney } from "@/utils/money";

export interface AccountDiagnostic {
  accountId: string;
  accountName: string;
  storedBalance: number;
  calculatedBalance: number;
  difference: number;
}

/**
 * Diagnóstico de saldo (B17): recalcula o saldo a partir dos
 * pagamentos efetivamente vigentes. Parcelas excluídas que já foram
 * pagas e revertidas (exclusão "daqui em diante"/quitação) NÃO
 * entram — antes geravam diferença falsa. Ajustes de saldo e saldo
 * inicial são transações pagas comuns, então o diagnóstico fecha.
 */
export class BalanceDiagnosticUsecase {
  execute(accounts: IAccount[], transactions: ITransaction[]): AccountDiagnostic[] {
    return accounts.map((account) => {
      let calculated = 0;

      for (const t of transactions) {
        const excludedInstallments = new Set(
          t.recurrence?.excludedInstallments ?? []
        );
        const excludedFixeds = t.recurrence?.excludedFixeds ?? [];

        t.paymentHistory.forEach((p, idx) => {
          if (!p.isPaid) return;
          if (
            t.kind === TransactionKind.INSTALLMENT &&
            excludedInstallments.has(idx + 1)
          ) {
            return;
          }
          if (t.kind === TransactionKind.FIXED) {
            const d = new Date(p.dueDate);
            const excluded = excludedFixeds.some(
              (ef) => ef.year === d.getUTCFullYear() && ef.month === d.getUTCMonth() + 1
            );
            if (excluded) return;
          }

          if (t.type === TransactionTypes.TRANSFER) {
            if (t.accountId === account.id) {
              calculated = subtractMoney(calculated, p.amount);
            } else if (t.targetAccountId === account.id) {
              calculated = addMoney(calculated, p.amount);
            }
          } else {
            const effectiveAccountId = p.paidAccountId ?? t.accountId;
            if (effectiveAccountId !== account.id) return;
            if (t.type === TransactionTypes.DEPOSIT) {
              calculated = addMoney(calculated, p.amount);
            } else if (t.type === TransactionTypes.WITHDRAW) {
              calculated = subtractMoney(calculated, p.amount);
            }
          }
        });
      }

      return {
        accountId: account.id,
        accountName: account.name,
        storedBalance: account.balance,
        calculatedBalance: calculated,
        difference: subtractMoney(account.balance, calculated),
      };
    });
  }
}
