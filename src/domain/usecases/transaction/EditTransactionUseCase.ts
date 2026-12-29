/**
 * EditTransactionUseCase — edição por escopo.
 *
 * - SINGLE: campos descritivos (description, categoryId) e conta de
 *   origem da série inteira. Trocar a conta migra também o
 *   `paidAccountId` dos pagamentos feitos, para o ledger derivado
 *   acompanhar o saldo gravado (antes só o cache mudava e o
 *   diagnóstico divergia nas duas contas).
 * - CURRENT_MONTH: valor de uma ocorrência, inclusive já resolvida
 *   (o saldo é recalculado pelo delta do ledger). Ocorrência
 *   virtual de fixa é materializada com o novo valor (B23).
 * - AMOUNT_FORWARD: valor das ocorrências não pagas a partir de um
 *   mês (comportamento histórico, mantido para compatibilidade).
 * - FORWARD (padrão na UI): data (dia), conta de origem e/ou valor
 *   desta ocorrência em diante. O histórico anterior é preservado:
 *   havendo ocorrências antes do mês escolhido, a série é dividida
 *   em duas transações no mesmo commit — a original termina na
 *   véspera do mês escolhido e a nova começa nele com os novos
 *   dados, levando as ocorrências (pagas e pendentes) sem duplicar
 *   nenhuma. No mês de origem não há divisão: vale para a série
 *   toda no mesmo documento.
 * - ALL: toda a série, inclusive ocorrências já resolvidas (a UI
 *   pede confirmação quando há resolvidas). Valor de parcelamento
 *   é o total, redistribuído em centavos exatos entre todas as
 *   parcelas; fixa/simples é o valor da ocorrência.
 *
 * Data em série recorrente muda só o dia: o mês de cada ocorrência
 * é preservado, para nunca duplicar duas ocorrências no mesmo mês
 * nem pular um mês. A data informada precisa estar no mês da
 * ocorrência editada (FORWARD) ou no mês de origem (ALL).
 *
 * Saldo sem fantasma: toda edição calcula o delta do ledger
 * derivado (`calculateAccountBalance`) da transação antes/depois
 * por conta afetada (origem antiga/nova, destino de transferência,
 * `paidAccountId`) e aplica esse delta ao saldo gravado relido
 * dentro da transação atômica — ocorrência resolvida que muda de
 * conta, data ou valor move exatamente o efeito dela, nem um
 * centavo a mais. Compra no cartão não tem conta de origem e não
 * mexe em saldo bancário; transferência troca a origem mantendo o
 * destino. Lançamento de sistema (ajuste/saldo inicial/
 * reconciliação) não muda valor, data nem conta por aqui.
 */

import { IRepository } from "@/domain/interfaces/repository/repository";
import {
  AtomicScope,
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
import { generateUID } from "@/utils/GenerateUid";
import { addMoney, roundMoney, splitAmount, subtractMoney, sumMoney } from "@/utils/money";
import {
  civilFromDate,
  compareCivil,
  isInCivilMonth,
  occurrenceDate,
} from "@/utils/civilDate";
import { calculateAccountBalance } from "@/domain/usecases/account/BalanceDiagnosticUsecase";
import { findOccurrence } from "./occurrences";
import { resolveSystemKind } from "./systemKind";
import {
  assertTransactionOwnership,
  loadOwnedAccount,
} from "./transactionOwnership";
import { OwnershipError } from "../shared/ownership";

export enum EditScope {
  SINGLE = "single",
  AMOUNT_FORWARD = "amount_forward",
  CURRENT_MONTH = "current_month",
  FORWARD = "forward",
  ALL = "all",
}

export interface EditPayload {
  description?: string;
  categoryId?: string;
  accountId?: string;
  amount?: number;
  dueDate?: Date;
}

const monthIndex = (year: number, month: number) => year * 12 + (month - 1);
const entryMonthIndex = (entry: IPaymentHistory) => {
  const { year, month } = civilFromDate(entry.dueDate);
  return monthIndex(year, month);
};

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
      const rounded = roundMoney(payload.amount);
      payload = { ...payload, amount: rounded };
      if (!Number.isFinite(rounded) || rounded <= 0) {
        throw new Error("Informe um valor válido para editar a transação.");
      }
    }
    if (
      payload.dueDate !== undefined &&
      (!(payload.dueDate instanceof Date) ||
        Number.isNaN(payload.dueDate.getTime()))
    ) {
      throw new Error("Data de vencimento inválida.");
    }

    const systemKind = resolveSystemKind(tx);
    if (
      (systemKind === "balance_adjustment" ||
        systemKind === "opening_balance" ||
        systemKind === "reconciliation") &&
      (payload.amount !== undefined ||
        payload.dueDate !== undefined ||
        payload.accountId !== undefined)
    ) {
      throw new Error(
        "Lançamento de sistema não muda valor, data nem conta. Use Ajustar saldo ou o Diagnóstico de Saldo."
      );
    }
    if (
      tx.creditCardId &&
      payload.accountId !== undefined &&
      payload.accountId !== tx.accountId
    ) {
      throw new Error(
        "Compra no cartão não tem conta de origem: quem mexe no saldo é o pagamento da fatura."
      );
    }

    const needsMonth =
      scope === EditScope.AMOUNT_FORWARD ||
      scope === EditScope.CURRENT_MONTH ||
      scope === EditScope.FORWARD;
    if (needsMonth && (!year || !month)) {
      throw new Error("year e month são obrigatórios para este escopo de edição");
    }
    if (
      (scope === EditScope.AMOUNT_FORWARD ||
        scope === EditScope.CURRENT_MONTH) &&
      payload.amount === undefined
    ) {
      throw new Error("amount é obrigatório para este escopo de edição");
    }

    // Plano puro (transação -> partes) executado sobre a leitura
    // vigente dentro da transação atômica quando disponível: uma
    // edição concorrente não é sobrescrita por plano velho.
    if (
      this.batch.runAtomic &&
      this.transactionRepository.deserialize &&
      this.accountRepository.deserialize
    ) {
      return this.batch.runAtomic(async (scopeAtomic) => {
        const raw = await scopeAtomic.get(
          this.transactionRepository.collectionName,
          transactionId
        );
        if (!raw) throw new Error("Transação não encontrada");
        const fresh = Transaction.fromData(
          this.transactionRepository.deserialize!(raw)
        );
        if (fresh.userId !== undefined && fresh.userId !== userId) {
          throw new OwnershipError("Transação pertence a outro usuário.");
        }
        const parts = planTransactionEdit(fresh, payload, scope, year, month);
        const accounts = await this.planAccountWrites(
          userId,
          fresh,
          parts,
          (accountId) => this.loadAccountAtomic(scopeAtomic, userId, accountId)
        );
        for (const part of parts) {
          scopeAtomic.set(
            this.transactionRepository.collectionName,
            part.id,
            this.transactionRepository.serialize(part)
          );
        }
        for (const account of accounts) {
          scopeAtomic.set(
            this.accountRepository.collectionName,
            account.id,
            this.accountRepository.serialize(account)
          );
        }
        return parts[parts.length - 1];
      });
    }

    const parts = planTransactionEdit(tx, payload, scope, year, month);
    const accounts = await this.planAccountWrites(
      userId,
      tx,
      parts,
      async (accountId) => {
        try {
          return await loadOwnedAccount(
            this.accountRepository,
            accountId,
            userId,
            this.userRepository
          );
        } catch (error) {
          if (error instanceof Error && error.message === "Conta não encontrada") {
            return null;
          }
          throw error;
        }
      }
    );
    const writes: StagedWrite[] = [
      ...parts.map((part) => stageSave(this.transactionRepository, part)),
      ...accounts.map((account) =>
        stageSave(this.accountRepository, account)
      ),
    ];
    await this.batch.commit(writes);
    return parts[parts.length - 1];
  }

  // ── Contas afetadas: delta do ledger + vínculos ───────────────────────────

  private async loadAccountAtomic(
    scope: AtomicScope,
    userId: string,
    accountId: string
  ): Promise<Account | null> {
    const raw = await scope.get(this.accountRepository.collectionName, accountId);
    if (!raw) return null;
    const account = Account.fromData(this.accountRepository.deserialize!(raw));
    if (account.userId !== undefined) {
      if (account.userId !== userId) {
        throw new OwnershipError("Conta pertence a outro usuário.");
      }
      return account;
    }
    if (this.userRepository) {
      const rawUser = await scope.get(this.userRepository.collectionName, userId);
      const accountsIds =
        (rawUser as { accountsIds?: string[] } | null)?.accountsIds ?? [];
      if (accountsIds.includes(accountId)) {
        return Account.fromData({ ...account, userId });
      }
    }
    throw new OwnershipError("Conta pertence a outro usuário.");
  }

  /**
   * Contas que precisam ser gravadas: saldo ajustado pelo delta do
   * ledger derivado da transação (antes -> depois) e vínculo
   * `transactionsIds` acompanhando cada parte. Conta apagada não
   * bloqueia a edição (o delta dela não tem onde pousar e o
   * diagnóstico das contas existentes não a enxerga); conta de
   * outro usuário bloqueia.
   */
  private async planAccountWrites(
    userId: string,
    before: Transaction,
    parts: Transaction[],
    loadAccount: (accountId: string) => Promise<Account | null>
  ): Promise<Account[]> {
    const affected = new Set<string>();
    for (const tx of [before, ...parts]) {
      if (tx.accountId) affected.add(tx.accountId);
      if (tx.targetAccountId) affected.add(tx.targetAccountId);
      for (const entry of tx.paymentHistory) {
        if (entry.paidAccountId) affected.add(entry.paidAccountId);
      }
    }

    // Conta nova precisa existir e ser do usuário antes de gravar.
    for (const part of parts) {
      if (part.accountId && part.accountId !== before.accountId) {
        const target = await loadAccount(part.accountId);
        if (!target) throw new Error("Conta não encontrada");
      }
    }

    const writes: Account[] = [];
    for (const accountId of affected) {
      const account = await loadAccount(accountId);
      if (!account) continue;
      const delta = subtractMoney(
        calculateAccountBalance(accountId, parts),
        calculateAccountBalance(accountId, [before])
      );
      let next = account;
      if (delta !== 0) {
        next = next.update({
          balance: addMoney(next.balance, delta),
          updatedAt: new Date(),
        });
      }
      for (const part of parts) {
        if (part.accountId === accountId) next = next.addTransaction(part.id);
      }
      if (
        before.accountId === accountId &&
        !parts.some(
          (part) => part.id === before.id && part.accountId === accountId
        )
      ) {
        next = next.removeTransaction(before.id);
      }
      if (next !== account) {
        writes.push(
          next.userId === undefined
            ? Account.fromData({ ...next, userId })
            : next
        );
      }
    }
    return writes;
  }
}

// ── Planos por escopo (puros) ─────────────────────────────────────────────

/**
 * Delta do ledger derivado por conta afetada (antes -> depois),
 * para a UI mostrar o antes/depois dos saldos na confirmação
 * antes de gravar qualquer coisa.
 */
export function editAccountDeltas(
  before: Transaction,
  parts: Transaction[]
): { accountId: string; delta: number }[] {
  const affected = new Set<string>();
  for (const tx of [before, ...parts]) {
    if (tx.accountId) affected.add(tx.accountId);
    if (tx.targetAccountId) affected.add(tx.targetAccountId);
    for (const entry of tx.paymentHistory) {
      if (entry.paidAccountId) affected.add(entry.paidAccountId);
    }
  }
  return [...affected]
    .map((accountId) => ({
      accountId,
      delta: subtractMoney(
        calculateAccountBalance(accountId, parts),
        calculateAccountBalance(accountId, [before])
      ),
    }))
    .filter(({ delta }) => delta !== 0);
}


export function planTransactionEdit(
  tx: Transaction,
  payload: EditPayload,
  scope: EditScope,
  year?: number,
  month?: number
): Transaction[] {
  switch (scope) {
    case EditScope.SINGLE:
      return [planSingle(tx, payload)];
    case EditScope.CURRENT_MONTH:
      return [planCurrentMonth(tx, payload, year!, month!)];
    case EditScope.AMOUNT_FORWARD:
      return [planAmountForward(tx, payload, year!, month!)];
    case EditScope.FORWARD:
      return planForward(tx, payload, year!, month!);
    case EditScope.ALL:
      return [planAll(tx, payload)];
    default:
      throw new Error("EditScope inválido");
  }
}

/** Migra `paidAccountId` dos pagos quando a conta da série muda. */
function migratePaidAccount(
  tx: Transaction,
  entries: IPaymentHistory[],
  newAccountId: string | undefined
): IPaymentHistory[] {
  if (
    newAccountId === undefined ||
    newAccountId === tx.accountId ||
    tx.creditCardId ||
    tx.type === TransactionTypes.TRANSFER
  ) {
    return entries;
  }
  return entries.map((entry) =>
    entry.isPaid ? { ...entry, paidAccountId: newAccountId } : entry
  );
}

function planSingle(tx: Transaction, payload: EditPayload): Transaction {
  return tx.update({
    description: payload.description ?? tx.description,
    categoryId: payload.categoryId ?? tx.categoryId,
    accountId: payload.accountId ?? tx.accountId,
    paymentHistory: migratePaidAccount(
      tx,
      tx.paymentHistory,
      payload.accountId
    ),
  });
}

function planCurrentMonth(
  tx: Transaction,
  payload: EditPayload,
  year: number,
  month: number
): Transaction {
  const occurrence = findOccurrence(tx, year, month);
  if (!occurrence) {
    throw new Error(`Não há ocorrência desta transação em ${month}/${year}.`);
  }
  const newAmount = payload.amount!;
  // Ocorrência virtual de fixa é materializada com o novo valor;
  // resolvida também pode mudar de valor — o delta do ledger
  // recalcula o saldo no commit.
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
      : tx.kind === TransactionKind.SIMPLE
        ? newAmount
        : tx.amount;

  return tx.update({
    amount: newTotal,
    description: payload.description ?? tx.description,
    categoryId: payload.categoryId ?? tx.categoryId,
    paymentHistory: updatedPaymentHistory,
  });
}

function planAmountForward(
  tx: Transaction,
  payload: EditPayload,
  year: number,
  month: number
): Transaction {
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
    newTotal = newAmount;
  } else {
    updatedPaymentHistory = tx.paymentHistory.map((p) =>
      p.isPaid ? p : { ...p, amount: newAmount }
    );
    newTotal = newAmount;
  }

  return tx.update({
    amount: newTotal,
    description: payload.description ?? tx.description,
    categoryId: payload.categoryId ?? tx.categoryId,
    accountId: payload.accountId ?? tx.accountId,
    paymentHistory: migratePaidAccount(
      tx,
      updatedPaymentHistory,
      payload.accountId
    ),
  });
}

/** Dia novo de uma série: a data precisa estar no mês âncora. */
function seriesDay(
  payload: EditPayload,
  anchorYear: number,
  anchorMonth: number
): number | undefined {
  if (payload.dueDate === undefined) return undefined;
  if (!isInCivilMonth(payload.dueDate, anchorYear, anchorMonth)) {
    throw new Error(
      "Em transação recorrente a edição muda só o dia de vencimento, sem trocar o mês de cada ocorrência (para não duplicar ocorrência no mesmo mês)."
    );
  }
  return civilFromDate(payload.dueDate).day;
}

function shiftDay(entries: IPaymentHistory[], day: number | undefined) {
  if (day === undefined) return entries;
  return entries.map((entry) => {
    const { year, month } = civilFromDate(entry.dueDate);
    return { ...entry, dueDate: occurrenceDate(year, month, day) };
  });
}

function planAll(tx: Transaction, payload: EditPayload): Transaction {
  const description = payload.description ?? tx.description;
  const categoryId = payload.categoryId ?? tx.categoryId;
  const accountId = payload.accountId ?? tx.accountId;
  if (
    tx.type === TransactionTypes.TRANSFER &&
    accountId !== undefined &&
    accountId === tx.targetAccountId
  ) {
    throw new Error("A conta de destino deve ser diferente da origem");
  }

  if (tx.kind === TransactionKind.SIMPLE) {
    const amount = payload.amount ?? tx.amount;
    const dueDate = payload.dueDate ?? tx.dueDate;
    const entries = tx.paymentHistory.map((entry) => ({
      ...entry,
      amount,
      dueDate,
    }));
    return tx.update({
      amount,
      dueDate,
      description,
      categoryId,
      accountId,
      paymentHistory: migratePaidAccount(tx, entries, payload.accountId),
    });
  }

  const start = civilFromDate(tx.dueDate);
  const day = seriesDay(payload, start.year, start.month);
  let entries = shiftDay(tx.paymentHistory, day);
  let amount = tx.amount;
  if (payload.amount !== undefined) {
    if (tx.kind === TransactionKind.INSTALLMENT) {
      // Total redistribuído entre TODAS as parcelas, resolvidas
      // inclusive — o delta do ledger recalcula os saldos.
      const parts = splitAmount(payload.amount, entries.length);
      entries = entries.map((entry, i) => ({ ...entry, amount: parts[i] }));
      amount = payload.amount;
    } else {
      entries = entries.map((entry) => ({ ...entry, amount: payload.amount! }));
      amount = payload.amount;
    }
  }

  return tx.update({
    amount,
    dueDate:
      day === undefined
        ? tx.dueDate
        : occurrenceDate(start.year, start.month, day),
    description,
    categoryId,
    accountId,
    paymentHistory: migratePaidAccount(tx, entries, payload.accountId),
  });
}

function planForward(
  tx: Transaction,
  payload: EditPayload,
  year: number,
  month: number
): Transaction[] {
  const occurrence = findOccurrence(tx, year, month);
  if (!occurrence) {
    throw new Error(`Não há ocorrência desta transação em ${month}/${year}.`);
  }
  const description = payload.description ?? tx.description;
  const categoryId = payload.categoryId ?? tx.categoryId;
  const newAccountId = payload.accountId ?? tx.accountId;
  if (
    tx.type === TransactionTypes.TRANSFER &&
    newAccountId !== undefined &&
    newAccountId === tx.targetAccountId
  ) {
    throw new Error("A conta de destino deve ser diferente da origem");
  }

  if (tx.kind === TransactionKind.SIMPLE) {
    return [planAll(tx, payload)];
  }

  const day = seriesDay(payload, year, month);
  const chosen = monthIndex(year, month);
  const start = civilFromDate(tx.dueDate);
  const hasHistoryBefore = monthIndex(start.year, start.month) < chosen;

  const transformFrom = (entries: IPaymentHistory[]) =>
    migratePaidAccount(
      tx,
      shiftDay(entries, day).map((entry) =>
        payload.amount === undefined
          ? entry
          : { ...entry, amount: payload.amount }
      ),
      newAccountId
    );

  if (!hasHistoryBefore) {
    // Mês de origem: vale para a série toda, sem dividir.
    const entries = transformFrom(tx.paymentHistory);
    return [
      tx.update({
        amount:
          tx.kind === TransactionKind.INSTALLMENT
            ? sumMoney(entries.map((e) => e.amount))
            : (payload.amount ?? tx.amount),
        dueDate:
          day === undefined ? tx.dueDate : occurrenceDate(year, month, day),
        description,
        categoryId,
        accountId: newAccountId,
        paymentHistory: entries,
      }),
    ];
  }

  // Split: anteriores ficam na transação original (encerrada na
  // véspera do mês escolhido); desta ocorrência em diante vai
  // para uma nova transação com data/conta/valor novos.
  const before: { entry: IPaymentHistory; index: number }[] = [];
  const from: { entry: IPaymentHistory; index: number }[] = [];
  tx.paymentHistory.forEach((entry, index) => {
    (entryMonthIndex(entry) < chosen ? before : from).push({ entry, index });
  });

  const originalDay = civilFromDate(tx.dueDate).day;
  const chosenOccurrence = occurrenceDate(year, month, originalDay);
  const newEndDate = new Date(chosenOccurrence.getTime() - 24 * 60 * 60 * 1000);

  const excludedInstallments = new Set(
    tx.recurrence?.excludedInstallments ?? []
  );
  const original = tx.update({
    amount:
      tx.kind === TransactionKind.INSTALLMENT
        ? sumMoney(before.map(({ entry }) => entry.amount))
        : tx.amount,
    description,
    categoryId,
    recurrence: {
      ...tx.recurrence,
      endDate: newEndDate,
      installmentsCount:
        tx.kind === TransactionKind.INSTALLMENT
          ? Math.max(before.length, 1)
          : tx.recurrence?.installmentsCount,
      excludedInstallments: [...excludedInstallments].filter((n) =>
        before.some(({ index }) => index + 1 === n)
      ),
      excludedFixeds: (tx.recurrence?.excludedFixeds ?? []).filter(
        (ef) => monthIndex(ef.year, ef.month) < chosen
      ),
    },
    paymentHistory: before.map(({ entry }) => entry),
  });

  const fromEntries = transformFrom(from.map(({ entry }) => entry));
  const fromPosition = new Map(from.map(({ index }, pos) => [index, pos]));
  const next = Transaction.fromData({
    ...tx,
    id: generateUID(),
    amount:
      tx.kind === TransactionKind.INSTALLMENT
        ? sumMoney(fromEntries.map((e) => e.amount))
        : (payload.amount ?? tx.amount),
    dueDate: occurrenceDate(year, month, day ?? originalDay),
    description,
    categoryId,
    accountId: newAccountId,
    recurrence: {
      ...tx.recurrence,
      installmentsCount:
        tx.kind === TransactionKind.INSTALLMENT
          ? fromEntries.length
          : tx.recurrence?.installmentsCount,
      excludedInstallments: [...excludedInstallments]
        .filter((n) => fromPosition.has(n - 1))
        .map((n) => fromPosition.get(n - 1)! + 1),
      excludedFixeds: (tx.recurrence?.excludedFixeds ?? []).filter(
        (ef) => monthIndex(ef.year, ef.month) >= chosen
      ),
    },
    paymentHistory: fromEntries,
  });

  return [original, next];
}
