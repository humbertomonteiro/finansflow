import { IRepository } from "../../interfaces/repository/repository";
import {
  IBatchWriter,
  stageSave,
} from "../../interfaces/repository/IBatchWriter";
import { Account } from "../../entities/account/Account";
import { User } from "../../entities/user/User";
import { Transaction } from "../../entities/transaction/Transaction";
import { IAccount } from "../../interfaces/account/IAccount";
import { TransactionTypes } from "../../enums/transaction/TransactionTypes";
import { TransactionKind } from "../../enums/transaction/TransactionKind";
import { todayCivil } from "../../../utils/civilDate";

const MAX_ACCOUNTS = 3;

/**
 * Cria uma conta já vinculada ao dono, num único commit atômico
 * (conta + vínculo em `users.accountsIds`). O limite de contas conta
 * as contas do dono por `userId`, incluindo legadas ainda ligadas
 * apenas pelo array.
 */
export class CreateAccountUsecase {
  constructor(
    private readonly accountRepository: IRepository<Account>,
    private readonly userRepository: IRepository<User>,
    private readonly batch: IBatchWriter,
    private readonly transactionRepository?: IRepository<Transaction>
  ) {}

  async execute(
    userId: string,
    account: Pick<IAccount, "name" | "balance">
  ): Promise<Account> {
    const userData = await this.userRepository.findById(userId);
    if (!userData) throw new Error("User not found");
    const user = User.fromData(userData);

    const owned = this.accountRepository.findByUserId
      ? await this.accountRepository.findByUserId(userId)
      : [];
    const ownedIds = new Set(owned.map((a) => a.id));
    const legacyCount = user.accountsIds.filter(
      (id) => !ownedIds.has(id)
    ).length;
    if (owned.length + legacyCount >= MAX_ACCOUNTS) {
      throw new Error(`User already has ${MAX_ACCOUNTS} accounts`);
    }

    const newAccount = Account.create({
      userId,
      name: account.name,
      balance: account.balance,
      transactionsIds: [],
      updatedAt: new Date(),
    });

    const updatedUser = user.addAccount(newAccount.id);

    // Saldo inicial diferente de zero nasce como lançamento pago
    // (B17): o diagnóstico de saldo fecha desde o primeiro dia.
    let accountToSave = newAccount;
    const writes = [stageSave(this.userRepository, updatedUser)];
    if (newAccount.balance !== 0 && this.transactionRepository) {
      const opening = Transaction.create({
        userId,
        type:
          newAccount.balance > 0
            ? TransactionTypes.DEPOSIT
            : TransactionTypes.WITHDRAW,
        kind: TransactionKind.SIMPLE,
        description: "Saldo inicial",
        systemKind: "opening_balance",
        amount: Math.abs(newAccount.balance),
        categoryId: "",
        accountId: newAccount.id,
        dueDate: todayCivil(),
        recurrence: {},
      });
      const paidOpening = opening.update({
        paymentHistory: opening.paymentHistory.map((p) => ({
          ...p,
          isPaid: true,
          paidAt: new Date(),
          paidAccountId: newAccount.id,
        })),
      });
      accountToSave = newAccount.addTransaction(paidOpening.id);
      writes.push(stageSave(this.transactionRepository, paidOpening));
    }
    writes.push(stageSave(this.accountRepository, accountToSave));

    await this.batch.commit(writes);

    return accountToSave;
  }
}
