import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { ICategory } from "@/domain/interfaces/category/ICategory";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { CardInvoiceResolver } from "@/utils/cardInvoices";
import { findOccurrence } from "./occurrences";
import { addMoney, sumMoney } from "@/utils/money";
import { isSystemTransaction } from "./systemKind";

export interface CategoryExpense {
  categoryId: string;
  categoryName: string;
  amount: number;
  percentage: number;
}

export interface CategoryExpensesSummary {
  expenses: CategoryExpense[];
  totalExpenses: number;
}

/**
 * Gastos por categoria do mês, consistentes com as métricas (B21):
 * mesma expansão de ocorrências do MetricsUsecase, incluindo
 * compras de cartão (antes excluídas, subestimando metas pagas no
 * cartão) e usando o valor da ocorrência do mês (antes, só o
 * primeiro payment). Pagamentos de fatura não contam (são a
 * liquidação das compras, já contadas).
 */
export class CalculateCategoryExpensesUsecase {
  execute(
    transactions: ITransaction[],
    categories: ICategory[],
    year: number,
    month: number,
    cardInvoices?: CardInvoiceResolver
  ): CategoryExpensesSummary {
    const expensesByCategory = new Map<string, number>();

    for (const transaction of transactions) {
      if (transaction.type !== TransactionTypes.WITHDRAW) continue;
      // Ajuste/saldo inicial/reconciliação explicam o saldo, não
      // são gasto: fora daqui (antes entravam como "Sem categoria"
      // e o total divergia das despesas do mês).
      if (isSystemTransaction(transaction)) continue;
      if (cardInvoices?.isInvoicePayment(transaction)) continue;

      const occurrence = findOccurrence(transaction, year, month);
      if (!occurrence) continue;

      const categoryId = transaction.categoryId || "uncategorized";
      expensesByCategory.set(
        categoryId,
        addMoney(expensesByCategory.get(categoryId) ?? 0, occurrence.amount)
      );
    }

    const totalExpenses = sumMoney([...expensesByCategory.values()]);

    const expenses: CategoryExpense[] = [...expensesByCategory.entries()].map(
      ([categoryId, amount]) => {
        const category = categories.find((cat) => cat.id === categoryId);
        return {
          categoryId,
          categoryName: category ? category.name : "Sem categoria",
          amount,
          percentage: totalExpenses > 0 ? (amount / totalExpenses) * 100 : 0,
        };
      }
    );

    expenses.sort((a, b) => b.amount - a.amount);

    return { expenses, totalExpenses };
  }
}
