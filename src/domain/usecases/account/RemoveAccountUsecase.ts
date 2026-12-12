import { IRepository } from "../../interfaces/repository/repository";
import {
  IBatchWriter,
  stageDelete,
  stageSave,
} from "../../interfaces/repository/IBatchWriter";
import { Account } from "../../entities/account/Account";
import { User } from "../../entities/user/User";
import { Transaction } from "../../entities/transaction/Transaction";
import { assertOwnership } from "../shared/ownership";

/**
 * Remove a conta do dono (S3/B20).
 *
 * A exclusão é bloqueada quando existem transações vinculadas à
 * conta (como origem, destino de transferência ou conta pagadora):
 * apagar a conta deixaria transações órfãs e o histórico divergente
 * do saldo. Sem vínculos, a remoção da conta e do vínculo no perfil
 * acontece num único commit atômico.
 */
export class RemoveAccountUsecase {
  constructor(
    private readonly accountRepository: IRepository<Account>,
    private readonly userRepository: IRepository<User>,
    private readonly transactionRepository: IRepository<Transaction>,
    private readonly batch: IBatchWriter
  ) {}

  async execute(accountId: string, userId: string): Promise<string> {
    const account = await this.accountRepository.findById(accountId);
    if (!account) throw new Error("Account not found");

    const userData = await this.userRepository.findById(userId);
    if (!userData) throw new Error("User not found");
    const user = User.fromData(userData);

    assertOwnership(
      account.userId,
      userId,
      user.accountsIds.includes(accountId),
      "Conta"
    );

    const userTransactions = this.transactionRepository.findByUserId
      ? await this.transactionRepository.findByUserId(userId)
      : [];
    const linked = userTransactions.some(
      (tx) =>
        tx.accountId === accountId ||
        tx.targetAccountId === accountId ||
        tx.paymentHistory.some((p) => p.paidAccountId === accountId)
    );
    const linkedLegacy = this.transactionRepository.getTransactionsForAccount
      ? (await this.transactionRepository.getTransactionsForAccount(accountId))
          .length > 0
      : false;
    if (linked || linkedLegacy) {
      throw new Error(
        "Esta conta possui transações vinculadas. Remova ou mova as transações antes de excluir a conta."
      );
    }

    const updatedUser = user.removeAccount(accountId);
    await this.batch.commit([
      stageDelete(this.accountRepository, accountId),
      stageSave(this.userRepository, updatedUser),
    ]);

    return `Account ${accountId} removed successfully`;
  }
}
