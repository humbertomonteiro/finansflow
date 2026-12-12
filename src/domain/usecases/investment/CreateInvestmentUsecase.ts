import { Investment } from "@/domain/entities/investment/Investment";
import { IRepository } from "@/domain/interfaces/repository/repository";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { assertTransactionOwnership } from "../transaction/transactionOwnership";

/**
 * Etiqueta uma transação do dono como investimento. A transação
 * precisa existir, pertencer ao usuário e ainda não ter etiqueta.
 */
export class CreateInvestmentUsecase {
  constructor(
    private readonly repo: IRepository<Investment>,
    private readonly transactionRepository: IRepository<Transaction>
  ) {}

  async execute(
    userId: string,
    transactionId: string,
    assetName: string,
    interestRate: number
  ): Promise<Investment> {
    const transaction =
      await this.transactionRepository.findById(transactionId);
    if (!transaction) throw new Error("Transação não encontrada");
    assertTransactionOwnership(transaction, userId);

    const existing = this.repo.findByUserId
      ? await this.repo.findByUserId(userId)
      : [];
    if (existing.some((inv) => inv.transactionId === transactionId)) {
      throw new Error("Esta transação já está etiquetada como investimento.");
    }

    const investment = Investment.create({
      userId,
      transactionId,
      assetName,
      interestRate,
    });
    await this.repo.save(investment);
    return investment;
  }
}
