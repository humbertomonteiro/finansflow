/**
 * EditTransactionUseCase — edição por escopo (B8/B10/B23).
 *
 * - SINGLE: campos descritivos (description, categoryId, accountId).
 *   Trocar a conta de uma transação com pagamentos feitos migra os
 *   saldos: estorna na conta antiga e reaplica na nova, por
 *   pagamento, respeitando `paidAccountId` (B10).
 * - CURRENT_MONTH: valor de uma ocorrência. Ocorrência virtual de
 *   fixa (mês futuro sem registro) é materializada com o novo valor
 *   (B23); parcela paga é imutável.
 * - AMOUNT_FORWARD: valor a partir de um mês. Para INSTALLMENT, o
 *   total gravado é a soma real do histórico atualizado (B8) — nunca
 *   o valor unitário. Para FIXED, meses virtuais futuros usam o novo
 *   `amount` base; registros não pagos a partir do alvo são
 *   atualizados.
 * - ALL: recalcula os não pagos (INSTALLMENT redistribui o total
 *   restante em centavos exatos entre as parcelas não pagas).
 *
 * Toda escrita (transação + saldos migrados) é um commit atômico.
 */

import { IRepository } from "@/domain/interfaces/repository/repository";
import {
  IBatchWriter,
  StagedWrite,
  stageSave,
} from "@/domain/interfaces/repository/IBatchWriter";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { IPaymentHistory } from "@/domain/interfaces/transaction/IPaymentHistory";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { Account } from "@/domain/entities/account/Account";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { User } from "@/domain/entities/user/User";
import { addMoney, roundMoney, splitAmount, subtractMoney, sumMoney } from "@/utils/money";
import { compareCivil } from "@/utils/civilDate";
import { findOccurrence } from "./occurrences";
import {
  assertTransactionOwnership,
  loadOwnedAccount,
} from "./transactionOwnership";

export enum EditScope {
  SINGLE = "single",
  AMOUNT_FORWARD = "amount_forward",
  CURRENT_MONTH = "current_month",
  ALL = "all",
}

export interface EditPayload {
  description?: string;
  categoryId?: string;
  accountId?: string;
  amount?: number;
  dueDate?: Date;
}

export class EditTransactionUseCase {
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
    payload: EditPayload,
    scope: EditScope,
    year?: number,
    month?: number
  ): Promise<Transaction> {
    const data = await this.transactionRepository.findById(transactionId);
    if (!data) throw new Error("Transação não encontrada");
    const tx = Transaction.fromData(data);

    await assertTransactionOwnership(tx, userId, {
      accountRepository: this.accountRepository,
      creditCardRepository: this.creditCardRepository,
      userRepository: this.userRepository,
    });

    if (payload.amount !== undefined) {
      payload = { ...payload, amount: roundMoney(payload.amount) };
    }

    switch (scope) {
      case EditScope.SINGLE:
        return this.editSingle(userId, tx, payload);
      case EditScope.AMOUNT_FORWARD:
        if (payload.amount === undefined) {
          throw new Error("amount é obrigatório para EditScope.AMOUNT_FORWARD");
        }
        if (!year || !month) {
          throw new Error(
            "year e month são obrigatórios para EditScope.AMOUNT_FORWARD"
          );
        }
        return this.editAmountForward(userId, tx, payload, year, month);
      case EditScope.CURRENT_MONTH:
        if (payload.amount === undefined) {
          throw new Error("amount é obrigatório para EditScope.CURRENT_MONTH");
        }
        if (!year || !month) {
          throw new Error(
            "year e month são obrigatórios para EditScope.CURRENT_MONTH"
          );
        }
        return this.editCurrentMonth(userId, tx, payload, year, month);
      case EditScope.ALL:
        return this.editAll(userId, tx, payload);
      default:
        throw new Error("EditScope inválido");
    }
  }

  // ── Troca de conta com migração de saldo (B10) ─────────────────────────────

  private async stageAccountChange(
    userId: string,
    tx: Transaction,
    newAccountId: string | undefined,
    writes: StagedWrite[]
  ): Promise<void> {
    if (
      newAccountId === undefined ||
      newAccountId === tx.accountId ||
      tx.creditCardId ||
      tx.type === TransactionTypes.TRANSFER
    ) {
      return;
    }
    const paidPayments = tx.paymentHistory.filter((p) => p.isPaid);
    if (paidPayments.length === 0) return;

    const accounts = new Map<string, Account>();
    const load = async (id: string) =>
      accounts.get(id) ??
      (await loadOwnedAccount(
        this.accountRepository,
        id,
        userId,
        this.userRepository
      ));

    // Valida a conta nova antes de qualquer estorno.
    await load(newAccountId);

    for (const payment of paidPayments) {
      const fromId = payment.paidAccountId ?? tx.accountId;
      if (!fromId || fromId === newAccountId) continue;
      const from = await load(fromId);
      const to = await load(newAccountId);
      const fromBalance =
        tx.type === TransactionTypes.DEPOSIT
          ? subtractMoney(from.balance, payment.amount)
          : addMoney(from.balance, payment.amount);
      const toBalance =
        tx.type === TransactionTypes.DEPOSIT
          ? addMoney(to.balance, payment.amount)
          : subtractMoney(to.balance, payment.amount);
      accounts.set(fromId, from.update({ balance: fromBalance, updatedAt: new Date() }));
      accounts.set(newAccountId, to.update({ balance: toBalance, updatedAt: new Date() }));
    }

    // Vínculo transactionsIds acompanha a troca.
    if (tx.accountId) {
      const old = await load(tx.accountId);
      accounts.set(tx.accountId, old.removeTransaction(tx.id));
    }
    const target = await load(newAccountId);
    accounts.set(newAccountId, target.addTransaction(tx.id));

    for (const account of accounts.values()) {
      writes.push(stageSave(this.accountRepository, account));
    }
  }

  private async commitEdit(
    userId: string,
    tx: Transaction,
    updated: Transaction,
    payload: EditPayload
  ): Promise<Transaction> {
    const writes: StagedWrite[] = [];
    await this.stageAccountChange(userId, tx, payload.accountId, writes);
    writes.push(stageSave(this.transactionRepository, updated));
    await this.batch.commit(writes);
    return updated;
  }

  // ── SINGLE ────────────────────────────────────────────────────────────────

  private async editSingle(
    userId: string,
    tx: Transaction,
    payload: EditPayload
  ): Promise<Transaction> {
    const updated = tx.update({
      description: payload.description ?? tx.description,
      categoryId: payload.categoryId ?? tx.categoryId,
      accountId: payload.accountId ?? tx.accountId,
    });
    return this.commitEdit(userId, tx, updated, payload);
  }

  // ── AMOUNT_FORWARD ────────────────────────────────────────────────────────

  private async editAmountForward(
    userId: string,
    tx: Transaction,
    payload: EditPayload,
    year: number,
    month: number
  ): Promise<Transaction> {
    const newAmount = payload.amount!;
    const target = findOccurrence(tx, year, month);
    if (!target) {
      throw new Error(`Não há ocorrência desta transação em ${month}/${year}.`);
    }

    let updatedPaymentHistory: IPaymentHistory[];
    let newTotal: number;

    if (tx.kind === TransactionKind.INSTALLMENT) {
      updatedPaymentHistory = tx.paymentHistory.map((p) => {
        if (p.isPaid) return p;
        return compareCivil(p.dueDate, target.dueDate) >= 0
          ? { ...p, amount: newAmount }
          : p;
      });
      // B8: o total é a soma real do histórico — nunca o unitário.
      newTotal = sumMoney(updatedPaymentHistory.map((p) => p.amount));
    } else if (tx.kind === TransactionKind.FIXED) {
      updatedPaymentHistory = tx.paymentHistory.map((p) => {
        if (p.isPaid) return p;
        return compareCivil(p.dueDate, target.dueDate) >= 0
          ? { ...p, amount: newAmount }
          : p;
      });
      // amount base dos meses virtuais futuros passa a ser o novo valor.
      newTotal = newAmount;
    } else {
      updatedPaymentHistory = tx.paymentHistory.map((p) =>
        p.isPaid ? p : { ...p, amount: newAmount }
      );
      newTotal = newAmount;
    }

    const updated = tx.update({
      amount: newTotal,
      description: payload.description ?? tx.description,
      categoryId: payload.categoryId ?? tx.categoryId,
      accountId: payload.accountId ?? tx.accountId,
      paymentHistory: updatedPaymentHistory,
    });
    return this.commitEdit(userId, tx, updated, payload);
  }

  // ── CURRENT_MONTH ─────────────────────────────────────────────────────────

  private async editCurrentMonth(
    userId: string,
    tx: Transaction,
    payload: EditPayload,
    year: number,
    month: number
  ): Promise<Transaction> {
    const occurrence = findOccurrence(tx, year, month);
    if (!occurrence) {
      throw new Error(`Não há ocorrência desta transação em ${month}/${year}.`);
    }
    if (occurrence.isPaid) {
      throw new Error("Não é possível editar uma parcela já paga");
    }

    const newAmount = payload.amount!;
    // B23: ocorrência virtual de fixa é materializada com o novo valor.
    const updatedPaymentHistory: IPaymentHistory[] = occurrence.isVirtual
      ? [...tx.paymentHistory, { ...occurrence.entry, amount: newAmount }].sort(
          (a, b) => a.dueDate.getTime() - b.dueDate.getTime()
        )
      : tx.paymentHistory.map((p, index) =>
          index === occurrence.entryIndex ? { ...p, amount: newAmount } : p
        );

    const newTotal =
      tx.kind === TransactionKind.INSTALLMENT
        ? sumMoney(updatedPaymentHistory.map((p) => p.amount))
        : tx.amount;

    const updated = tx.update({
      amount: newTotal,
      description: payload.description ?? tx.description,
      categoryId: payload.categoryId ?? tx.categoryId,
      accountId: payload.accountId ?? tx.accountId,
      paymentHistory: updatedPaymentHistory,
    });
    return this.commitEdit(userId, tx, updated, payload);
  }

  // ── ALL ───────────────────────────────────────────────────────────────────

  private async editAll(
    userId: string,
    tx: Transaction,
    payload: EditPayload
  ): Promise<Transaction> {
    const newAmount = payload.amount ?? tx.amount;
    const newDueDate = payload.dueDate;

    let updatedPaymentHistory: IPaymentHistory[];
    if (tx.kind === TransactionKind.INSTALLMENT) {
      // Redistribui o restante (total − já pago) entre as parcelas
      // não pagas, em centavos exatos.
      const paidTotal = sumMoney(
        tx.paymentHistory.filter((p) => p.isPaid).map((p) => p.amount)
      );
      const unpaidIndices = tx.paymentHistory
        .map((p, i) => (p.isPaid ? -1 : i))
        .filter((i) => i >= 0);
      const remaining = subtractMoney(newAmount, paidTotal);
      if (unpaidIndices.length > 0 && remaining <= 0) {
        throw new Error(
          "O novo total deve ser maior que a soma das parcelas já pagas"
        );
      }
      const parts =
        unpaidIndices.length > 0
          ? splitAmount(remaining, unpaidIndices.length)
          : [];
      const partByIndex = new Map(
        unpaidIndices.map((idx, i) => [idx, parts[i]])
      );
      updatedPaymentHistory = tx.paymentHistory.map((p, i) =>
        p.isPaid ? p : { ...p, amount: partByIndex.get(i)! }
      );
    } else {
      updatedPaymentHistory = tx.paymentHistory.map((p) => {
        if (p.isPaid) return p;
        if (tx.kind === TransactionKind.SIMPLE && newDueDate) {
          return { ...p, amount: newAmount, dueDate: newDueDate };
        }
        return { ...p, amount: newAmount };
      });
    }

    const updated = tx.update({
      amount: newAmount,
      description: payload.description ?? tx.description,
      categoryId: payload.categoryId ?? tx.categoryId,
      accountId: payload.accountId ?? tx.accountId,
      paymentHistory: updatedPaymentHistory,
      ...(newDueDate && tx.kind !== TransactionKind.INSTALLMENT
        ? { dueDate: newDueDate }
        : {}),
    });
    return this.commitEdit(userId, tx, updated, payload);
  }
}
