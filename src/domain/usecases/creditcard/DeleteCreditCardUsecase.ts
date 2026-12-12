import { IRepository } from "@/domain/interfaces/repository/repository";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { assertOwnership } from "../shared/ownership";

/**
 * Exclui o cartão do dono. A exclusão é bloqueada quando há compras
 * vinculadas (B20): apagar o cartão deixaria o histórico de compras
 * órfão e invisível, divergindo das faturas já pagas.
 */
export class DeleteCreditCardUsecase {
  constructor(
    private readonly repo: IRepository<CreditCard>,
    private readonly transactionRepository: IRepository<Transaction>
  ) {}

  async execute(userId: string, cardId: string): Promise<void> {
    const existing = await this.repo.findById(cardId);
    if (!existing) throw new Error("Cartão não encontrado");
    assertOwnership(existing.userId, userId, false, "Cartão");

    const purchases = this.transactionRepository.getTransactionsByCreditCard
      ? await this.transactionRepository.getTransactionsByCreditCard(cardId)
      : [];
    if (purchases.length > 0) {
      throw new Error(
        "Este cartão possui compras vinculadas. Remova as compras antes de excluir o cartão."
      );
    }

    await this.repo.delete(cardId);
  }
}
