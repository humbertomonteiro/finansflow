import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { IAccount } from "@/domain/interfaces/account/IAccount";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";

export interface MetricsType {
  balance: number;
  revenues: number;
  expenses: number;
  futureBalance: number;
  revenuesPaid: number;
  expensesPaid: number;
  projectedBalance: number;
}

export class MetricsUsecase {
  async execute(
    transactions: ITransaction[] | null,
    accounts: IAccount[] | null,
    month: number,
    year: number
  ): Promise<MetricsType> {
    if (!accounts || accounts.length === 0) {
      console.log("Nenhuma conta fornecida");
      return {
        balance: 0,
        revenues: 0,
        expenses: 0,
        futureBalance: 0,
        revenuesPaid: 0,
        expensesPaid: 0,
        projectedBalance: 0,
      };
    }

    if (!transactions) {
      console.log("Nenhuma transação fornecida");
      const baseBalance = accounts.reduce(
        (sum, account) => sum + (account.balance || 0),
        0
      );
      return {
        balance: baseBalance,
        revenues: 0,
        expenses: 0,
        futureBalance: 0,
        revenuesPaid: 0,
        expensesPaid: 0,
        projectedBalance: 0,
      };
    }

    // Validar mês e ano
    if (month < 1 || month > 12) throw new Error("Mês inválido");
    if (year < 2000) throw new Error("Ano inválido");

    // Calcular saldo base (soma dos saldos das contas)
    const balance = accounts.reduce(
      (sum, account) => sum + (account.balance || 0),
      0
    );

    // Inicializar métricas
    const metrics: MetricsType = {
      balance,
      revenues: 0,
      expenses: 0,
      futureBalance: 0,
      revenuesPaid: 0,
      expensesPaid: 0,
      projectedBalance: 0,
    };

    for (const transaction of transactions) {
      if (transaction.type === TransactionTypes.TRANSFER) continue;
      // Compras no cartão de crédito são rastreadas na página de cartões — não entram nas métricas de conta bancária
      if (transaction.creditCardId) continue;

      const isDeposit = transaction.type === TransactionTypes.DEPOSIT;
      const isExpense =
        transaction.type === TransactionTypes.WITHDRAW &&
        !!transaction.categoryId;
      if (!isDeposit && !isExpense) continue;

      let amount: number;
      let isPaid: boolean;

      if (transaction.kind === TransactionKind.FIXED) {
        // Para FIXED: busca o entry do mês no paymentHistory.
        // Se não encontrado e há endDate, a transação não se aplica a este mês (skip).
        // Se não encontrado e sem endDate, usa transaction.amount (valor base da fixa).
        const pay = transaction.paymentHistory.find((p) => {
          const d = new Date(p.dueDate);
          return d.getFullYear() === year && d.getMonth() + 1 === month;
        });

        if (!pay) {
          if (transaction.recurrence?.endDate) continue; // fora do período
          amount = transaction.amount;
          isPaid = false;
        } else {
          amount = pay.amount;
          isPaid = pay.isPaid;
        }
      } else {
        // SIMPLE e INSTALLMENT: paymentHistory[0] é o entry do mês (já filtrado)
        const pay = transaction.paymentHistory[0];
        amount = pay?.amount ?? transaction.amount;
        isPaid = pay?.isPaid ?? false;
      }

      if (isDeposit) {
        metrics.revenues += amount;
        if (isPaid) metrics.revenuesPaid += amount;
      } else {
        metrics.expenses += amount;
        if (isPaid) metrics.expensesPaid += amount;
      }
    }

    metrics.futureBalance = metrics.revenues - metrics.expenses;

    return metrics;
  }
}
