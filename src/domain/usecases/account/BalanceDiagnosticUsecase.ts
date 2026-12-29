import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { IAccount } from "@/domain/interfaces/account/IAccount";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { addMoney, roundMoney, subtractMoney } from "@/utils/money";
import { compareCivil, isInCivilMonth } from "@/utils/civilDate";
import { resolveSystemKind } from "@/domain/usecases/transaction/systemKind";

export interface AccountDiagnostic {
  accountId: string;
  accountName: string;
  storedBalance: number;
  calculatedBalance: number;
  difference: number;
  /**
   * Lançamentos de sistema pagos (ajuste/saldo inicial/
   * reconciliação) que compõem o calculado. Quando o usuário diz
   * "não resolvi nada" mas o calculado não é zero, é aqui que o
   * valor mora — antes eles eram invisíveis na lista.
   */
  systemPaidCount: number;
  systemPaidNet: number;
}

/**
 * Ledger derivado — fonte única do saldo "verdadeiro" de uma conta:
 * soma, em centavos, de todo pagamento confirmado que de fato mexeu
 * no saldo bancário. Espelha exatamente a regra do toggle
 * (PayerTransactionUseCase):
 *
 * - compra no cartão (`creditCardId`) nunca mexe em saldo bancário —
 *   quem mexe é o pagamento da fatura (WITHDRAW com `accountId`);
 * - transferência debita a origem e credita o destino;
 * - receita/despesa creditam/debitam a conta onde foi paga
 *   (`paidAccountId`), ou a conta da transação nos registros antigos;
 * - ocorrência excluída (parcela/fixa) ou depois do `endDate` não
 *   conta — exclusão "daqui em diante"/quitação já revertem o saldo
 *   ao excluir, contar de novo geraria diferença falsa;
 * - registro duplicado do mesmo mês (SIMPLE/FIXED) conta uma vez:
 *   o toggle só enxerga a primeira ocorrência do mês;
 * - saldo inicial e ajuste manual são transações pagas comuns
 *   ("Saldo inicial"/"Ajuste de saldo"), então entram na soma e o
 *   diagnóstico fecha desde o primeiro dia.
 *
 * O `account.balance` gravado é só um cache deste valor. Se os dois
 * divergirem, o cache está errado (ex.: toggles concorrentes antigos
 * se sobrescrevendo) e pode ser reconciliado para o derivado sem
 * criar lançamento novo — ver ReconcileAccountBalanceUsecase.
 */
export function calculateAccountBalance(
  accountId: string,
  transactions: ITransaction[]
): number {
  let calculated = 0;

  for (const t of transactions) {
    // Compra no cartão: sem efeito em saldo bancário.
    if (t.creditCardId && t.type !== TransactionTypes.TRANSFER) continue;

    const excludedInstallments = new Set(
      t.recurrence?.excludedInstallments ?? []
    );
    const excludedFixeds = t.recurrence?.excludedFixeds ?? [];
    const seenMonths = new Set<string>();

    t.paymentHistory.forEach((p, idx) => {
      if (!p.isPaid) return;
      const amount = roundMoney(p.amount);
      if (!Number.isFinite(amount) || amount <= 0) return;

      const due = new Date(p.dueDate);
      if (Number.isNaN(due.getTime())) return;

      if (
        t.kind === TransactionKind.INSTALLMENT &&
        excludedInstallments.has(idx + 1)
      ) {
        return;
      }
      if (t.kind === TransactionKind.FIXED) {
        const excluded = excludedFixeds.some(
          (ef) =>
            ef.year === due.getUTCFullYear() &&
            ef.month === due.getUTCMonth() + 1
        );
        if (excluded) return;
      }
      // Fora do escopo vigente (exclusão "daqui em diante" grava
      // endDate): o saldo já foi revertido na exclusão.
      if (
        t.recurrence?.endDate &&
        compareCivil(due, new Date(t.recurrence.endDate)) > 0
      ) {
        return;
      }
      // SIMPLE só tem a ocorrência do próprio mês de vencimento.
      if (
        t.kind === TransactionKind.SIMPLE &&
        !isInCivilMonth(
          due,
          new Date(t.dueDate).getUTCFullYear(),
          new Date(t.dueDate).getUTCMonth() + 1
        )
      ) {
        return;
      }
      // Duplicidade do mesmo mês conta uma vez (o toggle idempotente
      // só alterna a primeira ocorrência encontrada).
      if (t.kind !== TransactionKind.INSTALLMENT) {
        const monthKey = `${due.getUTCFullYear()}-${due.getUTCMonth() + 1}`;
        if (seenMonths.has(monthKey)) return;
        seenMonths.add(monthKey);
      }

      if (t.type === TransactionTypes.TRANSFER) {
        if (t.accountId === accountId) {
          calculated = subtractMoney(calculated, amount);
        } else if (t.targetAccountId === accountId) {
          calculated = addMoney(calculated, amount);
        }
      } else {
        const effectiveAccountId = p.paidAccountId ?? t.accountId;
        if (effectiveAccountId !== accountId) return;
        if (t.type === TransactionTypes.DEPOSIT) {
          calculated = addMoney(calculated, amount);
        } else if (t.type === TransactionTypes.WITHDRAW) {
          calculated = subtractMoney(calculated, amount);
        }
      }
    });
  }

  return calculated;
}

/**
 * Diagnóstico de saldo: compara o cache gravado (`account.balance`)
 * com o ledger derivado das transações confirmadas. Diferença
 * diferente de zero = cache divergiu do ledger (não é "ajuste
 * manual": ajuste manual gera lançamento e entra no ledger).
 */
export class BalanceDiagnosticUsecase {
  execute(
    accounts: IAccount[],
    transactions: ITransaction[]
  ): AccountDiagnostic[] {
    return accounts.map((account) => {
      const calculated = calculateAccountBalance(account.id, transactions);
      let systemPaidCount = 0;
      let systemPaidNet = 0;
      for (const t of transactions) {
        const kind = resolveSystemKind(t);
        if (
          kind !== "balance_adjustment" &&
          kind !== "opening_balance" &&
          kind !== "reconciliation"
        ) {
          continue;
        }
        for (const pay of t.paymentHistory) {
          if (!pay.isPaid) continue;
          if ((pay.paidAccountId ?? t.accountId) !== account.id) continue;
          systemPaidCount += 1;
          systemPaidNet =
            t.type === TransactionTypes.DEPOSIT
              ? addMoney(systemPaidNet, roundMoney(pay.amount))
              : subtractMoney(systemPaidNet, roundMoney(pay.amount));
        }
      }
      return {
        accountId: account.id,
        accountName: account.name,
        storedBalance: account.balance,
        calculatedBalance: calculated,
        difference: subtractMoney(account.balance, calculated),
        systemPaidCount,
        systemPaidNet,
      };
    });
  }
}
