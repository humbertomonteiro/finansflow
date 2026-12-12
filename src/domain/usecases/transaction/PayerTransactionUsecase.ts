import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { IRepository } from "../../interfaces/repository/repository";
import {
  IBatchWriter,
  StagedWrite,
  stageSave
} from "../../interfaces/repository/IBatchWriter";
import { IPaymentHistory } from "../../interfaces/transaction/IPaymentHistory";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { Account } from "@/domain/entities/account/Account";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { User } from "@/domain/entities/user/User";
import { addMoney, subtractMoney } from "@/utils/money";
import { findOccurrence } from "./occurrences";
import {
  assertTransactionOwnership,
  loadOwnedAccount
} from "./transactionOwnership";

/**
 * Pagar/desmarcar uma ocorrência (B6+B7+B11).
 *
 * - A ocorrência é validada contra o escopo real da transação
 *   (início, fim, exclusões, parcelas existentes): mês fora do
 *   parcelamento não cria parcela fantasma.
 * - A operação define o estado desejado (`targetPaid`); repetir a
 *   mesma chamada (clique duplo) é no-op — nunca debita duas vezes.
 *   Sem `targetPaid`, alterna o estado atual.
 * - Saldo(s) e transação são gravados num único commit atômico.
 * - O casamento de meses usa a data civil (sem mistura UTC/local).
 */
export class PayerTransactionUseCase {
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
    year: number,
    month: number,
    paidAccountId?: string,
    targetPaid?: boolean
  ): Promise<Transaction> {
    const tx = await this.loadTransaction(transactionId);
    await assertTransactionOwnership(tx, userId, {
      accountRepository: this.accountRepository,
      creditCardRepository: this.creditCardRepository,
      userRepository: this.userRepository,
    });

    const occurrence = findOccurrence(tx, year, month);
    if (!occurrence) {
      throw new Error(
        `Não há ocorrência desta transação em ${month}/${year}.`
      );
    }

    const desiredPaid = targetPaid ?? !occurrence.isPaid;
    if (desiredPaid === occurrence.isPaid) {
      // Idempotente: já está no estado desejado, nada muda.
      return tx;
    }

    const amount = occurrence.amount;
    const writes: StagedWrite[] = [];
    const updatedAccounts = new Map<string, Account>();

    const adjustAccount = async (
      accountId: string,
      type: TransactionTypes,
      isPaying: boolean
    ): Promise<void> => {
      const account =
        updatedAccounts.get(accountId) ??
        (await loadOwnedAccount(
          this.accountRepository,
          accountId,
          userId,
          this.userRepository
        ));
      const balance =
        type === TransactionTypes.DEPOSIT
          ? isPaying
            ? addMoney(account.balance, amount)
            : subtractMoney(account.balance, amount)
          : isPaying
            ? subtractMoney(account.balance, amount)
            : addMoney(account.balance, amount);
      updatedAccounts.set(
        accountId,
        account.update({ balance, updatedAt: new Date() })
      );
    };

    if (tx.type === TransactionTypes.TRANSFER) {
      if (!tx.accountId || !tx.targetAccountId) {
        throw new Error("Transferência sem conta de origem ou destino");
      }
      await adjustAccount(tx.accountId, TransactionTypes.WITHDRAW, desiredPaid);
      await adjustAccount(tx.targetAccountId, TransactionTypes.DEPOSIT, desiredPaid);
    } else if (!tx.creditCardId) {
      const accountToAdjust = desiredPaid
        ? (paidAccountId ?? tx.accountId)
        : (occurrence.entry.paidAccountId ?? tx.accountId);
      if (!accountToAdjust) {
        throw new Error("Transação sem conta para ajustar o saldo");
      }
      await adjustAccount(accountToAdjust, tx.type, desiredPaid);
    }
    // Compra no cartão: sem efeito em saldo bancário.

    const updatedEntry: IPaymentHistory = {
      ...occurrence.entry,
      isPaid: desiredPaid,
      paidAt: desiredPaid ? new Date() : null,
      ...(desiredPaid && !tx.creditCardId && tx.type !== TransactionTypes.TRANSFER
        ? { paidAccountId: paidAccountId ?? tx.accountId }
        : {}),
    };
    if (!desiredPaid) {
      delete updatedEntry.paidAccountId;
    }

    const updatedHistory = occurrence.isVirtual
      ? [...tx.paymentHistory, updatedEntry].sort(
          (a, b) => a.dueDate.getTime() - b.dueDate.getTime()
        )
      : tx.paymentHistory.map((entry, index) =>
          index === occurrence.entryIndex ? updatedEntry : entry
        );

    const updatedTx = tx.update({ paymentHistory: updatedHistory });
    writes.push(stageSave(this.transactionRepository, updatedTx));
    for (const account of updatedAccounts.values()) {
      writes.push(stageSave(this.accountRepository, account));
    }

    await this.batch.commit(writes);
    return updatedTx;
  }

  private async loadTransaction(transactionId: string): Promise<Transaction> {
    const direct = await this.transactionRepository.findById(transactionId);
    if (direct) return Transaction.fromData(direct);
    // Compatibilidade com ids de ocorrência legados "id-AAAA-M".
    const stripped = transactionId.replace(/-\d{4}-\d{1,2}$/, "");
    if (stripped !== transactionId) {
      const legacy = await this.transactionRepository.findById(stripped);
      if (legacy) return Transaction.fromData(legacy);
    }
    throw new Error("Transaction not found");
  }
}
