import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { IRepository } from "../../interfaces/repository/repository";
import {
  AtomicScope,
  IBatchWriter,
  StagedWrite,
  stageSave,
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
  loadOwnedAccount,
} from "./transactionOwnership";
import { OwnershipError } from "../shared/ownership";
import { resolveSystemKind } from "./systemKind";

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
 *
 * Concorrência (causa do saldo errado ao marcar/desmarcar tudo):
 * o caminho antigo lia a conta, calculava o saldo absoluto e
 * gravava em batch. Toggles em paralelo (resolver todos, cliques
 * rápidos, outra aba) liam o mesmo saldo inicial e o último a
 * gravar vencia — os demais ajustes sumiam do cache, embora as
 * transações ficassem marcadas. Agora a decisão roda dentro de
 * uma transação de leitura+escrita (`runAtomic`): transação e
 * conta são relidas na tentativa que commita, então cada toggle
 * decide sobre o estado vigente e o saldo cacheado acompanha o
 * ledger derivado das transações confirmadas.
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
    const initialTx = await this.loadTransaction(transactionId);
    // Ajuste/saldo inicial/reconciliação nascem resolvidos e
    // explicam o saldo: desmarcar um deles deixaria saldo sem
    // lançamento (era invisível na lista e parecia "pago sem ter").
    const systemKind = resolveSystemKind(initialTx);
    if (
      systemKind === "balance_adjustment" ||
      systemKind === "opening_balance" ||
      systemKind === "reconciliation"
    ) {
      throw new Error(
        "Lançamento de sistema já nasce resolvido e não pode ser desmarcado. Use Ajustar saldo ou o Diagnóstico de Saldo."
      );
    }
    await assertTransactionOwnership(initialTx, userId, {
      accountRepository: this.accountRepository,
      creditCardRepository: this.creditCardRepository,
      userRepository: this.userRepository,
    });

    if (
      this.batch.runAtomic &&
      this.transactionRepository.deserialize &&
      this.accountRepository.deserialize
    ) {
      return this.batch.runAtomic((scope) =>
        this.executeAtomic(
          scope,
          userId,
          initialTx.id,
          year,
          month,
          paidAccountId,
          targetPaid
        )
      );
    }

    // Fallback sem transação de leitura (fakes antigos): mesmo
    // cálculo, commit em batch com os valores lidos antes.
    const plan = await this.planToggle(
      userId,
      initialTx,
      year,
      month,
      paidAccountId,
      targetPaid,
      (accountId) =>
        loadOwnedAccount(
          this.accountRepository,
          accountId,
          userId,
          this.userRepository
        )
    );
    if (!plan.changed) return plan.transaction;
    const writes: StagedWrite[] = [
      stageSave(this.transactionRepository, plan.transaction),
      ...plan.accounts.map((account) =>
        stageSave(this.accountRepository, account)
      ),
    ];
    await this.batch.commit(writes);
    return plan.transaction;
  }

  /**
   * Dentro da transação atômica: relê a transação e as contas
   * afetadas antes de decidir. Sob contenção o Firestore repete
   * este callback com leituras frescas — é isso que torna o
   * toggle idempotente mesmo concorrente consigo mesmo.
   */
  private async executeAtomic(
    scope: AtomicScope,
    userId: string,
    transactionId: string,
    year: number,
    month: number,
    paidAccountId?: string,
    targetPaid?: boolean
  ): Promise<Transaction> {
    const rawTx = await scope.get(
      this.transactionRepository.collectionName,
      transactionId
    );
    if (!rawTx) throw new Error("Transaction not found");
    const tx = Transaction.fromData(
      this.transactionRepository.deserialize!(rawTx)
    );
    // A posse foi conferida antes; dentro da transação só garantimos
    // que o dono não mudou entre a leitura inicial e o commit.
    if (tx.userId !== undefined && tx.userId !== userId) {
      throw new OwnershipError("Transação pertence a outro usuário.");
    }

    const plan = await this.planToggle(
      userId,
      tx,
      year,
      month,
      paidAccountId,
      targetPaid,
      async (accountId) => {
        const rawAccount = await scope.get(
          this.accountRepository.collectionName,
          accountId
        );
        if (!rawAccount) throw new Error("Conta não encontrada");
        const account = Account.fromData(
          this.accountRepository.deserialize!(rawAccount)
        );
        if (account.userId !== undefined) {
          if (account.userId !== userId) {
            throw new OwnershipError("Conta pertence a outro usuário.");
          }
          return account;
        }
        // Legado sem userId: resolve pelo vínculo do usuário, ainda
        // dentro da transação, e grava já com o dono preenchido.
        if (this.userRepository) {
          const rawUser = await scope.get(
            this.userRepository.collectionName,
            userId
          );
          const accountsIds =
            (rawUser as { accountsIds?: string[] } | null)?.accountsIds ??
            [];
          if (accountsIds.includes(accountId)) {
            return Account.fromData({ ...account, userId });
          }
        }
        throw new OwnershipError("Conta pertence a outro usuário.");
      }
    );

    if (!plan.changed) return plan.transaction;

    // Todas as leituras já aconteceram (planToggle); só agora escreve.
    scope.set(
      this.transactionRepository.collectionName,
      plan.transaction.id,
      this.transactionRepository.serialize(plan.transaction)
    );
    for (const account of plan.accounts) {
      scope.set(
        this.accountRepository.collectionName,
        account.id,
        this.accountRepository.serialize(account)
      );
    }
    return plan.transaction;
  }

  /**
   * Calcula o resultado do toggle sem gravar nada: transação
   * atualizada + contas com saldo ajustado. `changed=false` quando
   * já está no estado desejado (idempotente).
   */
  private async planToggle(
    userId: string,
    tx: Transaction,
    year: number,
    month: number,
    paidAccountId: string | undefined,
    targetPaid: boolean | undefined,
    loadAccount: (accountId: string) => Promise<Account>
  ): Promise<{
    changed: boolean;
    transaction: Transaction;
    accounts: Account[];
  }> {
    void userId;
    const occurrence = findOccurrence(tx, year, month);
    if (!occurrence) {
      throw new Error(
        `Não há ocorrência desta transação em ${month}/${year}.`
      );
    }

    const desiredPaid = targetPaid ?? !occurrence.isPaid;
    if (desiredPaid === occurrence.isPaid) {
      return { changed: false, transaction: tx, accounts: [] };
    }

    const amount = occurrence.amount;
    const updatedAccounts = new Map<string, Account>();

    const adjustAccount = async (
      accountId: string,
      type: TransactionTypes,
      isPaying: boolean
    ): Promise<void> => {
      const account =
        updatedAccounts.get(accountId) ?? (await loadAccount(accountId));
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
      await adjustAccount(
        tx.targetAccountId,
        TransactionTypes.DEPOSIT,
        desiredPaid
      );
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

    return {
      changed: true,
      transaction: tx.update({ paymentHistory: updatedHistory }),
      accounts: [...updatedAccounts.values()],
    };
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
