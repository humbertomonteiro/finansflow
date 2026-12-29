import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { IAccount } from "@/domain/interfaces/account/IAccount";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { CardInvoiceResolver } from "@/utils/cardInvoices";
import { findOccurrence } from "@/domain/usecases/transaction/occurrences";
import { addMoney, subtractMoney, sumMoney } from "@/utils/money";
import { isSystemTransaction } from "@/domain/usecases/transaction/systemKind";

export interface MetricsType {
  balance: number;
  revenues: number;
  expenses: number;
  futureBalance: number;
  revenuesPaid: number;
  expensesPaid: number;
  projectedBalance: number;
}

/**
 * Métricas do mês a partir da expansão única de ocorrências (B15):
 * o próprio usecase expande/filtra o mês (antes dependia do
 * chamador passar a lista já expandida e lia `paymentHistory[0]`
 * sem comparar mês/ano). `projectedBalance` é o saldo atual mais o
 * líquido pendente do mês — não é mais o campo morto sempre zero.
 */
export class MetricsUsecase {
  async execute(
    transactions: ITransaction[] | null,
    accounts: IAccount[] | null,
    month: number,
    year: number,
    cardInvoices?: CardInvoiceResolver
  ): Promise<MetricsType> {
    if (month < 1 || month > 12) throw new Error("Mês inválido");
    if (year < 2000) throw new Error("Ano inválido");

    const balance = sumMoney((accounts ?? []).map((a) => a.balance || 0));
    const metrics: MetricsType = {
      balance,
      revenues: 0,
      expenses: 0,
      futureBalance: 0,
      revenuesPaid: 0,
      expensesPaid: 0,
      projectedBalance: balance,
    };
    if (!transactions) return metrics;

    for (const transaction of transactions) {
      if (transaction.type === TransactionTypes.TRANSFER) continue;
      // Sistema não é receita/despesa (ajuste positivo não vira
      // receita; ajuste negativo já não virava despesa).
      if (isSystemTransaction(transaction)) continue;
      // Pagamento de fatura só liquida as compras do cartão — contar
      // os dois duplicaria a despesa.
      if (cardInvoices?.isInvoicePayment(transaction)) continue;

      const isCard = !!transaction.creditCardId;
      const isDeposit =
        transaction.type === TransactionTypes.DEPOSIT && !isCard;
      const isExpense =
        transaction.type === TransactionTypes.WITHDRAW &&
        (!!transaction.categoryId || isCard);
      if (!isDeposit && !isExpense) continue;

      const occurrence = findOccurrence(transaction, year, month);
      if (!occurrence) continue;

      let isPaid = occurrence.isPaid;
      // Compra no cartão conta como paga quando o ciclo dela está
      // integralmente quitado (pagamento parcial não quita).
      if (isCard && cardInvoices) {
        isPaid = cardInvoices.isResolved(
          transaction.creditCardId!,
          occurrence.dueDate
        );
      }

      if (isDeposit) {
        metrics.revenues = addMoney(metrics.revenues, occurrence.amount);
        if (isPaid) {
          metrics.revenuesPaid = addMoney(metrics.revenuesPaid, occurrence.amount);
        }
      } else {
        metrics.expenses = addMoney(metrics.expenses, occurrence.amount);
        if (isPaid) {
          metrics.expensesPaid = addMoney(metrics.expensesPaid, occurrence.amount);
        }
      }
    }

    metrics.futureBalance = subtractMoney(metrics.revenues, metrics.expenses);
    metrics.projectedBalance = addMoney(
      balance,
      subtractMoney(
        subtractMoney(metrics.revenues, metrics.revenuesPaid),
        subtractMoney(metrics.expenses, metrics.expensesPaid)
      )
    );

    return metrics;
  }
}
