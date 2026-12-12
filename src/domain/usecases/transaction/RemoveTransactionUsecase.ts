import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";
import { IRepository } from "@/domain/interfaces/repository/repository";
import {
  IBatchWriter,
  StagedWrite,
  stageDelete,
  stageSave
} from "@/domain/interfaces/repository/IBatchWriter";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { Account } from "@/domain/entities/account/Account";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { User } from "@/domain/entities/user/User";
import { Investment } from "@/domain/entities/investment/Investment";
import { IPaymentHistory } from "@/domain/interfaces/transaction/IPaymentHistory";
import { addMoney, subtractMoney, sumMoney } from "@/utils/money";
import {
  civilFromDate,
  compareCivil,
  occurrenceDate
} from "@/utils/civilDate";
import { findOccurrence } from "./occurrences";
import {
  assertTransactionOwnership,
  loadOwnedAccount
} from "./transactionOwnership";

export interface BalanceUpdate {
  message: string;
  balanceUpdate: number;
  needsAccountRefresh?: boolean;
  /** Snapshot para o "Desfazer" (Etapa 3, PR B). */
  undo?: TransactionUndoSnapshot;
}

/** Pagamento cujo efeito no saldo foi revertido pela remoção. */
export interface ReversedPayment {
  accountId: string;
  amount: number;
}

/**
 * Tudo o que o `RestoreTransactionUsecase` precisa para desfazer a
 * remoção de forma atômica: a transação como estava antes (mesmo
 * id e vínculos), os pagamentos revertidos (para reaplicar no
 * saldo), se o documento foi excluído ou apenas alterado
 * (exclusões/endDate), o estorno de transferência e as etiquetas
 * de investimento removidas em cascata.
 */
export interface TransactionUndoSnapshot {
  transaction: Transaction;
  deletedDocument: boolean;
  reversedPayments: ReversedPayment[];
  transfer?: {
    sourceAccountId: string;
    targetAccountId: string;
    paidTotal: number;
  };
  deletedInvestments: Investment[];
}

/**
 * Remoção de transações com escopos (B1/B2/B4/B5/B10/B20).
 *
 * - Os escopos valem também para compras de cartão (sem ajuste de
 *   saldo bancário): "só esta parcela" exclui a parcela, não o
 *   parcelamento inteiro.
 * - SIMPLE com CURRENT_MONTH equivale a deletar (a listagem não
 *   conhece exclusões de simples).
 * - Reversões respeitam `paidAccountId` de cada pagamento: quem
 *   pagou de outra conta tem o estorno na conta certa.
 * - Transferências revertem origem e destino.
 * - Tudo (transação + saldos + vínculos + etiqueta de investimento
 *   quando o documento some) é gravado num único commit atômico.
 */
export class RemoveTransactionUsecase {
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
    transactionId: string,
    scope: TransactionRemovalScope,
    year?: number,
    month?: number
  ): Promise<BalanceUpdate> {
    const data = await this.transactionRepository.findById(transactionId);
    if (!data) throw new Error("Transaction not found");
    const tx = Transaction.fromData(data);

    await assertTransactionOwnership(tx, userId, {
      accountRepository: this.accountRepository,
      creditCardRepository: this.creditCardRepository,
      userRepository: this.userRepository,
    });

    if (tx.type === TransactionTypes.TRANSFER) {
      return this.removeTransfer(userId, tx);
    }

    const isCard = !!tx.creditCardId;

    switch (scope) {
      case TransactionRemovalScope.ALL:
        return this.removeAll(userId, tx, isCard);
      case TransactionRemovalScope.CURRENT_MONTH: {
        if (!year || !month) throw new Error("Year and Month required");
        if (tx.kind === TransactionKind.SIMPLE) {
          return this.removeAll(userId, tx, isCard);
        }
        return this.removeCurrentMonth(userId, tx, isCard, year, month);
      }
      case TransactionRemovalScope.FROM_MONTH_ONWARD: {
        if (!year || !month) throw new Error("Year and Month required");
        if (tx.kind === TransactionKind.SIMPLE) {
          return this.removeAll(userId, tx, isCard);
        }
        return this.removeFromMonthOnward(userId, tx, isCard, year, month);
      }
      default:
        throw new Error("Escopo de remoção inválido");
    }
  }

  // ── Reversões de saldo ────────────────────────────────────────────────────

  /** Estorna pagamentos pagos, cada um na conta que o pagou (B10). */
  private async stageReversals(
    userId: string,
    tx: Transaction,
    payments: IPaymentHistory[],
    writes: StagedWrite[]
  ): Promise<{ accounts: Map<string, Account>; reversed: ReversedPayment[] }> {
    const accounts = new Map<string, Account>();
    const reversed: ReversedPayment[] = [];
    if (tx.creditCardId) return { accounts, reversed };

    for (const payment of payments) {
      if (!payment.isPaid) continue;
      const accountId = payment.paidAccountId ?? tx.accountId;
      if (!accountId) continue;
      const account =
        accounts.get(accountId) ??
        (await loadOwnedAccount(
          this.accountRepository,
          accountId,
          userId,
          this.userRepository
        ));
      const balance =
        tx.type === TransactionTypes.DEPOSIT
          ? subtractMoney(account.balance, payment.amount)
          : addMoney(account.balance, payment.amount);
      accounts.set(
        accountId,
        account.update({ balance, updatedAt: new Date() })
      );
      reversed.push({ accountId, amount: payment.amount });
    }

    for (const account of accounts.values()) {
      writes.push(stageSave(this.accountRepository, account));
    }
    return { accounts, reversed };
  }

  private async stageInvestmentCleanup(
    userId: string,
    tx: Transaction,
    writes: StagedWrite[]
  ): Promise<Investment[]> {
    const deleted: Investment[] = [];
    if (!this.investmentRepository?.findByUserId) return deleted;
    const investments = await this.investmentRepository.findByUserId(userId);
    for (const investment of investments) {
      if (investment.transactionId === tx.id) {
        writes.push(stageDelete(this.investmentRepository, investment.id));
        deleted.push(Investment.fromData(investment));
      }
    }
    return deleted;
  }

  private mainAccountBalance(
    tx: Transaction,
    accounts: Map<string, Account>
  ): number {
    if (tx.accountId && accounts.has(tx.accountId)) {
      return accounts.get(tx.accountId)!.balance;
    }
    return 0;
  }

  // ── Escopos ───────────────────────────────────────────────────────────────

  private async removeAll(
    userId: string,
    tx: Transaction,
    isCard: boolean
  ): Promise<BalanceUpdate> {
    const writes: StagedWrite[] = [];
    const { accounts, reversed } = await this.stageReversals(
      userId,
      tx,
      tx.paymentHistory,
      writes
    );

    if (!isCard && tx.accountId) {
      const account =
        accounts.get(tx.accountId) ??
        (await loadOwnedAccount(
          this.accountRepository,
          tx.accountId,
          userId,
          this.userRepository
        ));
      const updated = account.removeTransaction(tx.id);
      // Substitui a escrita anterior da conta (mesmo commit).
      const existingIndex = writes.findIndex(
        (w) => w.collection === "accounts" && w.id === account.id
      );
      const write = stageSave(this.accountRepository, updated);
      if (existingIndex >= 0) writes[existingIndex] = write;
      else writes.push(write);
      accounts.set(tx.accountId, updated);
    }

    writes.push(stageDelete(this.transactionRepository, tx.id));
    const deletedInvestments = await this.stageInvestmentCleanup(
      userId,
      tx,
      writes
    );
    await this.batch.commit(writes);

    return {
      message: `Transaction ${tx.id} and all its occurrences were removed successfully.`,
      balanceUpdate: this.mainAccountBalance(tx, accounts),
      needsAccountRefresh: true,
      undo: {
        transaction: tx,
        deletedDocument: true,
        reversedPayments: reversed,
        deletedInvestments,
      },
    };
  }

  private async removeCurrentMonth(
    userId: string,
    tx: Transaction,
    isCard: boolean,
    year: number,
    month: number
  ): Promise<BalanceUpdate> {
    const occurrence = findOccurrence(tx, year, month);
    if (!occurrence) {
      throw new Error(`No occurrence found for ${month}/${year}.`);
    }

    const writes: StagedWrite[] = [];
    const { accounts, reversed } = await this.stageReversals(
      userId,
      tx,
      [occurrence.entry],
      writes
    );

    let updatedTx: Transaction;
    if (tx.kind === TransactionKind.INSTALLMENT) {
      const excluded = new Set(tx.recurrence.excludedInstallments ?? []);
      excluded.add(occurrence.entryIndex + 1);
      updatedTx = tx.update({
        recurrence: {
          ...tx.recurrence,
          excludedInstallments: [...excluded].sort((a, b) => a - b),
        },
      });
    } else {
      // FIXED
      const excluded = tx.recurrence.excludedFixeds ?? [];
      const already = excluded.some(
        (ef) => ef.year === year && ef.month === month
      );
      updatedTx = tx.update({
        recurrence: {
          ...tx.recurrence,
          excludedFixeds: already ? excluded : [...excluded, { year, month }],
        },
      });
    }

    writes.push(stageSave(this.transactionRepository, updatedTx));
    await this.batch.commit(writes);

    return {
      message: `Occurrence for ${month}/${year} of transaction ${tx.id} was removed successfully.`,
      balanceUpdate: this.mainAccountBalance(tx, accounts),
      needsAccountRefresh: !isCard,
      undo: {
        transaction: tx,
        deletedDocument: false,
        reversedPayments: reversed,
        deletedInvestments: [],
      },
    };
  }

  private async removeFromMonthOnward(
    userId: string,
    tx: Transaction,
    isCard: boolean,
    year: number,
    month: number
  ): Promise<BalanceUpdate> {
    const occurrence = findOccurrence(tx, year, month);
    if (!occurrence) {
      throw new Error(`No occurrence found for ${month}/${year}.`);
    }

    const writes: StagedWrite[] = [];
    const affectedPayments = tx.paymentHistory.filter(
      (p) => compareCivil(p.dueDate, occurrence.dueDate) >= 0
    );
    const { accounts, reversed } = await this.stageReversals(
      userId,
      tx,
      affectedPayments,
      writes
    );

    // Novo fim: véspera civil da ocorrência alvo.
    const start = civilFromDate(tx.dueDate);
    const targetOccurrence = occurrenceDate(year, month, start.day);
    const newEndDate = new Date(targetOccurrence.getTime() - 24 * 60 * 60 * 1000);

    let deletedDocument = false;
    let deletedInvestments: Investment[] = [];
    if (compareCivil(newEndDate, tx.dueDate) < 0) {
      deletedDocument = true;
      // Nada resta antes do mês alvo: o documento inteiro sai.
      if (!isCard && tx.accountId) {
        const account =
          accounts.get(tx.accountId) ??
          (await loadOwnedAccount(
            this.accountRepository,
            tx.accountId,
            userId,
            this.userRepository
          ));
        const updated = account.removeTransaction(tx.id);
        const existingIndex = writes.findIndex(
          (w) => w.collection === "accounts" && w.id === account.id
        );
        const write = stageSave(this.accountRepository, updated);
        if (existingIndex >= 0) writes[existingIndex] = write;
        else writes.push(write);
        accounts.set(tx.accountId, updated);
      }
      writes.push(stageDelete(this.transactionRepository, tx.id));
      deletedInvestments = await this.stageInvestmentCleanup(
        userId,
        tx,
        writes
      );
    } else {
      const updatedTx = tx.update({
        recurrence: { ...tx.recurrence, endDate: newEndDate },
      });
      writes.push(stageSave(this.transactionRepository, updatedTx));
    }

    await this.batch.commit(writes);

    return {
      message: `Occurrences from ${month}/${year} onward for transaction ${tx.id} were removed successfully.`,
      balanceUpdate: this.mainAccountBalance(tx, accounts),
      needsAccountRefresh: !isCard,
      undo: {
        transaction: tx,
        deletedDocument,
        reversedPayments: reversed,
        deletedInvestments,
      },
    };
  }

  private async removeTransfer(
    userId: string,
    tx: Transaction
  ): Promise<BalanceUpdate> {
    if (!tx.accountId || !tx.targetAccountId) {
      throw new Error("Transferência sem conta de origem ou destino");
    }
    const writes: StagedWrite[] = [];
    const paidTotal = sumMoney(
      tx.paymentHistory.filter((p) => p.isPaid).map((p) => p.amount)
    );

    const source = await loadOwnedAccount(
      this.accountRepository,
      tx.accountId,
      userId,
      this.userRepository
    );
    let updatedSource = source.removeTransaction(tx.id);
    if (paidTotal > 0) {
      updatedSource = updatedSource.update({
        balance: addMoney(updatedSource.balance, paidTotal),
        updatedAt: new Date(),
      });
      const target = await this.accountRepository.findById(
        tx.targetAccountId
      );
      if (target) {
        const targetAccount = Account.fromData(target);
        writes.push(
          stageSave(
            this.accountRepository,
            targetAccount.update({
              balance: subtractMoney(targetAccount.balance, paidTotal),
              updatedAt: new Date(),
            })
          )
        );
      }
    }
    writes.push(stageSave(this.accountRepository, updatedSource));
    writes.push(stageDelete(this.transactionRepository, tx.id));
    const deletedInvestments = await this.stageInvestmentCleanup(
      userId,
      tx,
      writes
    );
    await this.batch.commit(writes);

    return {
      message: `Transfer ${tx.id} removed successfully.`,
      balanceUpdate: updatedSource.balance,
      needsAccountRefresh: true,
      undo: {
        transaction: tx,
        deletedDocument: true,
        reversedPayments: [],
        transfer: {
          sourceAccountId: tx.accountId,
          targetAccountId: tx.targetAccountId,
          paidTotal,
        },
        deletedInvestments,
      },
    };
  }
}
