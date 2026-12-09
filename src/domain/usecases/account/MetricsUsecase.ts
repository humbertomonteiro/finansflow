import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { IAccount } from "@/domain/interfaces/account/IAccount";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { CardInvoiceResolver } from "@/utils/cardInvoices";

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
    year: number,
    cardInvoices?: CardInvoiceResolver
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
      // "Fatura X" só liquida as compras do cartão — contar as duas coisas duplicaria
      if (cardInvoices?.isInvoicePayment(transaction)) continue;

      const isCard = !!transaction.creditCardId;
      const isDeposit =
        transaction.type === TransactionTypes.DEPOSIT && !isCard;
      const isExpense =
        transaction.type === TransactionTypes.WITHDRAW &&
        (!!transaction.categoryId || isCard);
      if (!isDeposit && !isExpense) continue;

      let amount: number;
      let isPaid: boolean;
      let payDate: Date;

      if (transaction.kind === TransactionKind.FIXED) {
        const pay = transaction.paymentHistory.find((p) => {
          const d = new Date(p.dueDate);
          return d.getFullYear() === year && d.getMonth() + 1 === month;
        });

        if (!pay) {
          if (transaction.recurrence?.endDate) continue;
          amount = transaction.amount;
          isPaid = false;
          payDate = new Date(
            year,
            month - 1,
            new Date(transaction.dueDate).getDate()
          );
        } else {
          amount = pay.amount;
          isPaid = pay.isPaid;
          payDate = new Date(pay.dueDate);
        }
      } else {
        const pay = transaction.paymentHistory[0];
        amount = pay?.amount ?? transaction.amount;
        isPaid = pay?.isPaid ?? false;
        payDate = new Date(pay?.dueDate ?? transaction.dueDate);
      }

      // Compra no cartão conta como "paga" quando a fatura dela foi quitada
      if (isCard && !isPaid && cardInvoices) {
        isPaid = cardInvoices.isResolved(transaction.creditCardId!, payDate);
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
