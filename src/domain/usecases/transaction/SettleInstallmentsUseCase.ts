import { IRepository } from "@/domain/interfaces/repository/repository";
import {
  IBatchWriter,
  stageSave,
} from "@/domain/interfaces/repository/IBatchWriter";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { Account } from "@/domain/entities/account/Account";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { User } from "@/domain/entities/user/User";
import { addMoney, roundMoney, subtractMoney } from "@/utils/money";
import { todayCivil } from "@/utils/civilDate";
import {
  assertTransactionOwnership,
  loadOwnedAccount,
} from "./transactionOwnership";

export interface SettleResult {
  updatedTx: ITransaction;
  settlementTx: ITransaction;
}

/**
 * Quitação de parcelamento (B3+B6): valida tudo antes de escrever e
 * grava quitação + saldo + encerramento do parcelamento num único
 * commit atômico — sem compensações best-effort. A quitação respeita
 * o tipo original (receita credita, despesa debita) e a conta
 * pagadora precisa pertencer ao usuário.
 */
export class SettleInstallmentsUseCase {
  constructor(
    private readonly transactionRepository: IRepository<Transaction>,
    private readonly accountRepository: IRepository<Account>,
    private readonly batch: IBatchWriter,
    private readonly userRepository?: IRepository<User>,
    private readonly creditCardRepository?: IRepository<CreditCard>
  ) {}

  async execute(
    userId: string,
    transactionId: string,
    settlementAmount: number,
    payingAccountId: string
  ): Promise<SettleResult> {
    const data = await this.transactionRepository.findById(transactionId);
    if (!data) throw new Error("Transação não encontrada");
    const tx = Transaction.fromData(data);

    await assertTransactionOwnership(tx, userId, {
      accountRepository: this.accountRepository,
      creditCardRepository: this.creditCardRepository,
      userRepository: this.userRepository,
    });

    if (tx.kind !== TransactionKind.INSTALLMENT) {
      throw new Error("Somente transações parceladas podem ser quitadas");
    }
    if (!Number.isFinite(settlementAmount) || settlementAmount <= 0) {
      throw new Error("Valor de quitação inválido");
    }
    if (
      tx.type !== TransactionTypes.WITHDRAW &&
      tx.type !== TransactionTypes.DEPOSIT
    ) {
      throw new Error(
        "Somente parcelamentos de receita ou despesa podem ser quitados"
      );
    }

    const excluded = new Set<number>(tx.recurrence?.excludedInstallments ?? []);
    const remainingIndices: number[] = [];
    tx.paymentHistory.forEach((p, i) => {
      if (!p.isPaid && !excluded.has(i + 1)) remainingIndices.push(i + 1);
    });
    if (remainingIndices.length === 0) {
      throw new Error("Não há parcelas pendentes para quitar");
    }

    const account = await loadOwnedAccount(
      this.accountRepository,
      payingAccountId,
      userId,
      this.userRepository
    );

    const amount = roundMoney(settlementAmount);
    const today = todayCivil();
    const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);

    const updatedOriginal = tx.update({
      recurrence: {
        ...tx.recurrence,
        excludedInstallments: [...excluded, ...remainingIndices].sort(
          (a, b) => a - b
        ),
        endDate: yesterday,
      },
    });

    const settlementTx = Transaction.create({
      userId,
      type: tx.type,
      kind: TransactionKind.SIMPLE,
      description: `Quitação: ${tx.description || "Parcelamento"}`,
      amount,
      categoryId: tx.categoryId,
      accountId: payingAccountId,
      dueDate: today,
      recurrence: {},
    });
    const paidSettlement = settlementTx.update({
      paymentHistory: settlementTx.paymentHistory.map((p) => ({
        ...p,
        isPaid: true,
        paidAt: new Date(),
        paidAccountId: payingAccountId,
      })),
    });

    const updatedAccount = account
      .update({
        balance:
          tx.type === TransactionTypes.DEPOSIT
            ? addMoney(account.balance, amount)
            : subtractMoney(account.balance, amount),
        updatedAt: new Date(),
      })
      .addTransaction(paidSettlement.id);

    await this.batch.commit([
      stageSave(this.transactionRepository, paidSettlement),
      stageSave(this.accountRepository, updatedAccount),
      stageSave(this.transactionRepository, updatedOriginal),
    ]);

    return { updatedTx: updatedOriginal, settlementTx: paidSettlement };
  }
}
