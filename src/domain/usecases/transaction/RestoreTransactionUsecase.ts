import { IRepository } from "@/domain/interfaces/repository/repository";
import {
  IBatchWriter,
  StagedWrite,
  stageSave
} from "@/domain/interfaces/repository/IBatchWriter";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { Account } from "@/domain/entities/account/Account";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { User } from "@/domain/entities/user/User";
import { Investment } from "@/domain/entities/investment/Investment";
import { addMoney, subtractMoney } from "@/utils/money";
import {
  BalanceUpdate,
  TransactionUndoSnapshot
} from "./RemoveTransactionUsecase";
import {
  assertTransactionOwnership,
  loadOwnedAccount
} from "./transactionOwnership";

/**
 * Desfaz uma remoção de transação (Etapa 3, PR B): restaura a
 * transação com o mesmo id e vínculos, reaplica no saldo os
 * pagamentos que a remoção reverteu, religa a transação à conta e
 * recria as etiquetas de investimento removidas em cascata —
 * tudo num único commit atômico.
 *
 * Proteção contra desfazer duplicado (clique duplo no toast): se o
 * estado atual já é o restaurado, lança erro sem reaplicar saldos.
 */
export class RestoreTransactionUsecase {
  constructor(
    private readonly transactionRepository: IRepository<Transaction>,
    private readonly accountRepository: IRepository<Account>,
    private readonly batch: IBatchWriter,
    private readonly userRepository?: IRepository<User>,
    private readonly creditCardRepository?: IRepository<CreditCard>,
    private readonly investmentRepository?: IRepository<Investment>
  ) {}

  async execute(
    userId: string,
    snapshot: TransactionUndoSnapshot
  ): Promise<BalanceUpdate> {
    const tx = snapshot.transaction;

    await assertTransactionOwnership(tx, userId, {
      accountRepository: this.accountRepository,
      creditCardRepository: this.creditCardRepository,
      userRepository: this.userRepository,
    });

    const current = await this.findCurrent(snapshot);
    if (this.isAlreadyRestored(snapshot, current)) {
      throw new Error("Esta exclusão já foi desfeita.");
    }

    const writes: StagedWrite[] = [stageSave(this.transactionRepository, tx)];
    const accounts = new Map<string, Account>();

    const loadAccount = async (accountId: string): Promise<Account> => {
      const cached = accounts.get(accountId);
      if (cached) return cached;
      const account = await loadOwnedAccount(
        this.accountRepository,
        accountId,
        userId,
        this.userRepository
      );
      accounts.set(accountId, account);
      return account;
    };

    // Reaplica os pagamentos revertidos (inverso do estorno).
    for (const payment of snapshot.reversedPayments) {
      const account = await loadAccount(payment.accountId);
      const balance =
        tx.type === TransactionTypes.DEPOSIT
          ? addMoney(account.balance, payment.amount)
          : subtractMoney(account.balance, payment.amount);
      accounts.set(
        payment.accountId,
        account.update({ balance, updatedAt: new Date() })
      );
    }

    // Transferência: origem volta a debitar, destino volta a creditar.
    if (snapshot.transfer) {
      const { sourceAccountId, targetAccountId, paidTotal } =
        snapshot.transfer;
      const source = await loadAccount(sourceAccountId);
      let restoredSource = source.addTransaction(tx.id);
      if (paidTotal > 0) {
        restoredSource = restoredSource.update({
          balance: subtractMoney(restoredSource.balance, paidTotal),
          updatedAt: new Date(),
        });
        const targetData =
          await this.accountRepository.findById(targetAccountId);
        if (targetData) {
          const target = Account.fromData(targetData);
          accounts.set(
            targetAccountId,
            target.update({
              balance: addMoney(target.balance, paidTotal),
              updatedAt: new Date(),
            })
          );
        }
      }
      accounts.set(sourceAccountId, restoredSource);
    } else if (snapshot.deletedDocument && tx.accountId && !tx.creditCardId) {
      // Religa a transação à conta (a remoção tirou o id da lista).
      const account = await loadAccount(tx.accountId);
      accounts.set(tx.accountId, account.addTransaction(tx.id));
    }

    for (const account of accounts.values()) {
      writes.push(stageSave(this.accountRepository, account));
    }

    if (this.investmentRepository) {
      for (const investment of snapshot.deletedInvestments) {
        writes.push(stageSave(this.investmentRepository, investment));
      }
    }

    await this.batch.commit(writes);

    const mainBalance =
      tx.accountId && accounts.has(tx.accountId)
        ? accounts.get(tx.accountId)!.balance
        : 0;

    return {
      message: `Transaction ${tx.id} was restored successfully.`,
      balanceUpdate: mainBalance,
      needsAccountRefresh: true,
    };
  }

  /**
   * Estado atual da transação. Com as regras owner-only publicadas,
   * um `get` em documento inexistente avalia `resource.data.userId`
   * sobre null e retorna permission-denied (não "não encontrado") —
   * para snapshot de documento excluído, esse erro significa
   * justamente "continua apagado".
   */
  private async findCurrent(
    snapshot: TransactionUndoSnapshot
  ): Promise<Transaction | null> {
    try {
      return await this.transactionRepository.findById(snapshot.transaction.id);
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (snapshot.deletedDocument && code === "permission-denied") {
        return null;
      }
      throw error;
    }
  }

  /**
   * O desfazer só faz sentido se a remoção ainda está vigente:
   * documento excluído continua ausente, ou a recorrência atual
   * difere da do snapshot (exclusão de ocorrência/endDate).
   */
  private isAlreadyRestored(
    snapshot: TransactionUndoSnapshot,
    current: Transaction | null
  ): boolean {
    if (snapshot.deletedDocument) return current !== null;
    if (!current) return false;
    const before = snapshot.transaction.recurrence;
    const now = current.recurrence;
    const sameList = (a?: unknown[], b?: unknown[]) =>
      JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
    const sameEnd =
      (before.endDate?.getTime() ?? null) ===
      (now.endDate
        ? new Date(now.endDate).getTime()
        : null);
    return (
      sameList(before.excludedInstallments, now.excludedInstallments) &&
      sameList(before.excludedFixeds, now.excludedFixeds) &&
      sameEnd
    );
  }
}
