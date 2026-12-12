import { IRepository } from "../../interfaces/repository/repository";
import {
  IBatchWriter,
  StagedWrite,
  stageSave,
} from "../../interfaces/repository/IBatchWriter";
import { Account } from "../../entities/account/Account";
import { User } from "../../entities/user/User";
import { Transaction } from "../../entities/transaction/Transaction";
import { IAccount } from "../../interfaces/account/IAccount";
import { TransactionTypes } from "../../enums/transaction/TransactionTypes";
import { TransactionKind } from "../../enums/transaction/TransactionKind";
import { assertOwnership } from "../shared/ownership";
import { roundMoney, subtractMoney } from "../../../utils/money";
import { todayCivil } from "../../../utils/civilDate";

/**
 * Atualiza uma conta do dono (S3). Mudança manual de saldo gera uma
 * transação de ajuste paga no mesmo commit (B17) — o saldo nunca
 * muda sem um lançamento que o explique, e o diagnóstico fecha.
 */
export class UpdateAccountUsecase {
  constructor(
    private readonly accountRepository: IRepository<Account>,
    private readonly userRepository: IRepository<User>,
    private readonly batch?: IBatchWriter,
    private readonly transactionRepository?: IRepository<Transaction>
  ) {}

  async execute(
    accountId: string,
    userId: string,
    props: Partial<Omit<IAccount, "id" | "userId">>
  ): Promise<Account> {
    const existingData = await this.accountRepository.findById(accountId);
    if (!existingData) throw new Error("Account not found");
    const existing = Account.fromData(existingData);

    const userData = await this.userRepository.findById(userId);
    if (!userData) throw new Error("User not found");
    const user = User.fromData(userData);

    assertOwnership(
      existing.userId,
      userId,
      user.accountsIds.includes(accountId),
      "Conta"
    );

    let updated = existing.update({
      name: props.name ?? existing.name,
      balance: props.balance ?? existing.balance,
      updatedAt: new Date(),
    });

    const delta =
      props.balance !== undefined
        ? subtractMoney(roundMoney(props.balance), existing.balance)
        : 0;

    if (delta !== 0) {
      if (!this.batch || !this.transactionRepository) {
        throw new Error(
          "Ajuste de saldo requer escrita atômica (batch) configurada"
        );
      }
      const adjustment = Transaction.create({
        userId,
        type: delta > 0 ? TransactionTypes.DEPOSIT : TransactionTypes.WITHDRAW,
        kind: TransactionKind.SIMPLE,
        description: "Ajuste de saldo",
        amount: Math.abs(delta),
        categoryId: "",
        accountId,
        dueDate: todayCivil(),
        recurrence: {},
      });
      const paidAdjustment = adjustment.update({
        paymentHistory: adjustment.paymentHistory.map((p) => ({
          ...p,
          isPaid: true,
          paidAt: new Date(),
          paidAccountId: accountId,
        })),
      });
      updated = updated.addTransaction(paidAdjustment.id);

      const writes: StagedWrite[] = [
        stageSave(this.transactionRepository, paidAdjustment),
        stageSave(this.accountRepository, updated),
      ];
      await this.batch.commit(writes);
      return updated;
    }

    if (this.batch) {
      await this.batch.commit([stageSave(this.accountRepository, updated)]);
    } else {
      await this.accountRepository.update(accountId, updated);
    }
    return updated;
  }
}
