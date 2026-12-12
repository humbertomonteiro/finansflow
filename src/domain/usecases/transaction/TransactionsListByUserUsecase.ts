import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { IRepository } from "@/domain/interfaces/repository/repository";

/**
 * Lista as transações do dono numa única query escopada por
 * `userId` (B25 — substitui o N+1 sequencial por conta/cartão),
 * mesclando documentos legados sem `userId` alcançáveis pelos
 * vínculos (contas/cartões do usuário) até a migração rodar.
 * Erros propagam (B26): nada de `null` silencioso indistinguível
 * de "sem dados".
 */
export class TransactionsListByUserUsecase {
  constructor(
    private readonly transactionRepository: IRepository<ITransaction>
  ) {}

  async execute(
    userId: string,
    legacyAccountIds: string[] = [],
    legacyCreditCardIds: string[] = []
  ): Promise<ITransaction[]> {
    if (!this.transactionRepository.findByUserId) {
      throw new Error("Repositório sem consulta por usuário");
    }
    const byOwner = await this.transactionRepository.findByUserId(userId);
    const byId = new Map(byOwner.map((tx) => [tx.id, tx]));

    const legacyQueries: Promise<ITransaction[]>[] = [];
    if (this.transactionRepository.getTransactionsForAccount) {
      for (const accountId of legacyAccountIds) {
        legacyQueries.push(
          this.transactionRepository.getTransactionsForAccount(accountId)
        );
      }
    }
    if (this.transactionRepository.getTransactionsByCreditCard) {
      for (const cardId of legacyCreditCardIds) {
        legacyQueries.push(
          this.transactionRepository.getTransactionsByCreditCard(cardId)
        );
      }
    }
    const legacyResults = await Promise.all(legacyQueries);
    for (const tx of legacyResults.flat()) {
      if (tx.userId === undefined && !byId.has(tx.id)) {
        byId.set(tx.id, tx);
      }
    }

    return [...byId.values()];
  }
}
