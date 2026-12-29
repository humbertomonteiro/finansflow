import { IPaymentHistory } from "../../interfaces/transaction/IPaymentHistory";
import { IRecurrence } from "../../interfaces/transaction/IRecurrence";
import { ITransaction, SystemKind } from "../../interfaces/transaction/ITransaction";
import { generateUID } from "../../../utils/GenerateUid";
import { TransactionTypes } from "../../enums/transaction/TransactionTypes";
import {
  InvalidAmountError,
  InvalidTransactionKindError,
  InvalidTransactionTypeError,
} from "../../../errors/transaction/TransactionErrors";
import { TransactionKind } from "../../enums/transaction/TransactionKind";
import { roundMoney, splitAmount } from "../../../utils/money";
import { stripUndefinedDeep } from "../../../utils/firestoreData";
import {
  addCivilMonths,
  civilFromDate,
  civilMonthsBetween,
  compareCivil,
  occurrenceDate,
} from "../../../utils/civilDate";

/** Teto de negócio para parcelamentos (B12): 30 anos de parcelas. */
export const MAX_INSTALLMENTS = 360;

function isValidDate(date: unknown): date is Date {
  return date instanceof Date && !Number.isNaN(date.getTime());
}

/** Normaliza um vencimento para a data civil (meia-noite UTC). */
function toCivilDate(date: Date): Date {
  const { year, month, day } = civilFromDate(date);
  return occurrenceDate(year, month, day);
}

export class Transaction implements ITransaction {
  public readonly id: string;
  public readonly userId?: string;
  public readonly amount: number;
  public readonly type: TransactionTypes;
  public readonly dueDate: Date;
  public readonly description?: string;
  public readonly categoryId: string;
  public readonly accountId?: string;
  public readonly creditCardId?: string;
  public readonly targetAccountId?: string;
  public readonly invoiceCardId?: string;
  public readonly invoiceCycle?: string;
  public readonly systemKind?: SystemKind;
  public readonly kind: TransactionKind;
  public readonly recurrence: IRecurrence;
  public readonly paymentHistory: IPaymentHistory[];

  private constructor(props: ITransaction) {
    this.id = props.id;
    this.userId = props.userId;
    this.amount = props.amount;
    this.type = props.type;
    this.dueDate = props.dueDate;
    this.description = props.description;
    this.categoryId = props.categoryId;
    this.accountId = props.accountId;
    this.creditCardId = props.creditCardId;
    this.targetAccountId = props.targetAccountId;
    this.invoiceCardId = props.invoiceCardId;
    this.invoiceCycle = props.invoiceCycle;
    this.systemKind = props.systemKind;
    this.kind = props.kind;
    this.recurrence = props.recurrence;
    this.paymentHistory = props.paymentHistory;
  }

  static create(
    props: Omit<ITransaction, "id" | "paymentHistory"> & { userId: string }
  ): Transaction {
    const normalized = {
      ...props,
      amount: roundMoney(props.amount),
      dueDate: isValidDate(props.dueDate)
        ? toCivilDate(props.dueDate)
        : props.dueDate,
      recurrence: {
        ...props.recurrence,
        endDate:
          props.recurrence?.endDate && isValidDate(props.recurrence.endDate)
            ? toCivilDate(props.recurrence.endDate)
            : props.recurrence?.endDate,
      },
    };
    this.validate(normalized);

    const paymentHistory = this.generatePaymentHistory(
      normalized.kind,
      normalized.recurrence,
      normalized.dueDate,
      normalized.amount
    );

    return new Transaction({
      id: generateUID(),
      ...normalized,
      paymentHistory,
    });
  }

  /**
   * Reconstrói a entidade a partir do documento gravado, revalidando
   * os invariantes (B19): valores não finitos e datas inválidas são
   * rejeitados aqui em vez de contaminarem saldos e métricas.
   * Valores legados em float são arredondados para centavos.
   */
  static fromData(data: ITransaction): Transaction {
    const normalized: ITransaction = {
      ...data,
      amount: roundMoney(data.amount),
      dueDate: isValidDate(data.dueDate) ? toCivilDate(data.dueDate) : data.dueDate,
      recurrence: {
        ...(data.recurrence ?? {}),
        endDate:
          data.recurrence?.endDate && isValidDate(data.recurrence.endDate)
            ? toCivilDate(data.recurrence.endDate)
            : data.recurrence?.endDate,
      },
      paymentHistory: (data.paymentHistory ?? []).map((payment) => ({
        ...payment,
        amount: roundMoney(payment.amount),
        dueDate: isValidDate(payment.dueDate)
          ? toCivilDate(payment.dueDate)
          : payment.dueDate,
      })),
    };
    Transaction.validate(normalized);
    return new Transaction(normalized);
  }

  update(props: Partial<Omit<ITransaction, "id" | "userId">>): Transaction {
    const mergedProps = {
      userId: this.userId,
      amount:
        props.amount !== undefined ? roundMoney(props.amount) : this.amount,
      type: props.type ?? this.type,
      dueDate:
        props.dueDate !== undefined && isValidDate(props.dueDate)
          ? toCivilDate(props.dueDate)
          : (props.dueDate ?? this.dueDate),
      description: props.description ?? this.description,
      categoryId: props.categoryId ?? this.categoryId,
      accountId: props.accountId ?? this.accountId,
      creditCardId: props.creditCardId ?? this.creditCardId,
      targetAccountId: props.targetAccountId ?? this.targetAccountId,
      invoiceCardId: props.invoiceCardId ?? this.invoiceCardId,
      invoiceCycle: props.invoiceCycle ?? this.invoiceCycle,
      systemKind: props.systemKind ?? this.systemKind,
      kind: props.kind ?? this.kind,
      recurrence: props.recurrence ?? this.recurrence,
      paymentHistory: props.paymentHistory ?? this.paymentHistory,
    };

    Transaction.validate(mergedProps);

    return new Transaction({
      id: this.id,
      ...mergedProps,
    });
  }

  withCategoryId(categoryId: string): Transaction {
    return this.update({ categoryId });
  }

  private static validate(
    props: Omit<ITransaction, "id" | "paymentHistory">
  ): void {
    if (!Number.isFinite(props.amount) || props.amount <= 0)
      throw new InvalidAmountError();
    if (!Object.values(TransactionTypes).includes(props.type))
      throw new InvalidTransactionTypeError();
    if (!Object.values(TransactionKind).includes(props.kind))
      throw new InvalidTransactionKindError();
    if (!isValidDate(props.dueDate)) {
      throw new Error("Data de vencimento inválida");
    }
    if (
      props.recurrence?.endDate !== undefined &&
      !isValidDate(props.recurrence.endDate)
    ) {
      throw new Error("Data final inválida");
    }
    if (props.kind === TransactionKind.INSTALLMENT) {
      const count = props.recurrence?.installmentsCount;
      if (
        count === undefined ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > MAX_INSTALLMENTS
      ) {
        throw new Error(
          `Número de parcelas deve ser um inteiro entre 1 e ${MAX_INSTALLMENTS}`
        );
      }
    }
    if (props.type === TransactionTypes.TRANSFER) {
      if (!props.accountId || !props.targetAccountId) {
        throw new Error("Transferência exige conta de origem e de destino");
      }
      if (props.accountId === props.targetAccountId) {
        throw new Error("A conta de destino deve ser diferente da origem");
      }
    }
  }

  addPaymentRecord(payment: IPaymentHistory): Transaction {
    return new Transaction({
      ...this,
      paymentHistory: [...this.paymentHistory, payment],
    });
  }

  generateNextPayment(): Transaction {
    if (this.kind !== TransactionKind.FIXED) {
      return this;
    }

    const lastPayment = this.paymentHistory.reduce(
      (latest, current) =>
        current.dueDate > (latest?.dueDate || new Date(0)) ? current : latest,
      null as IPaymentHistory | null
    );

    const lastDueDate = lastPayment?.dueDate || this.dueDate;
    const nextDueDate = addCivilMonths(lastDueDate, 1);

    if (
      this.recurrence.endDate &&
      compareCivil(nextDueDate, this.recurrence.endDate) > 0
    ) {
      return this;
    }

    return this.addPaymentRecord({
      isPaid: false,
      dueDate: nextDueDate,
      paidAt: null,
      amount: this.amount,
    });
  }

  private static generatePaymentHistory(
    kind: TransactionKind,
    recurrence: IRecurrence,
    dueDate: Date,
    amount: number
  ): IPaymentHistory[] {
    switch (kind) {
      case TransactionKind.SIMPLE:
        return [this.createPaymentRecord(dueDate, amount)];

      case TransactionKind.INSTALLMENT:
        return this.generateInstallmentHistory(recurrence, dueDate, amount);

      case TransactionKind.FIXED:
        return this.generateFixedRecurrenceHistory(recurrence, dueDate, amount);

      default:
        throw new InvalidTransactionKindError();
    }
  }

  private static createPaymentRecord(
    dueDate: Date,
    amount: number
  ): IPaymentHistory {
    return {
      isPaid: false,
      dueDate,
      paidAt: null,
      amount,
    };
  }

  private static generateInstallmentHistory(
    recurrence: IRecurrence,
    startDate: Date,
    amount: number
  ): IPaymentHistory[] {
    const count = recurrence.installmentsCount;
    if (
      count === undefined ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > MAX_INSTALLMENTS
    ) {
      throw new Error(
        `Número de parcelas deve ser um inteiro entre 1 e ${MAX_INSTALLMENTS}`
      );
    }

    // Divisão exata em centavos: a soma das parcelas fecha o total (B14).
    const amounts = splitAmount(amount, count);
    return amounts.map((installmentAmount, i) =>
      this.createPaymentRecord(addCivilMonths(startDate, i), installmentAmount)
    );
  }

  private static generateFixedRecurrenceHistory(
    recurrence: IRecurrence,
    startDate: Date,
    amount: number
  ): IPaymentHistory[] {
    if (recurrence.endDate) {
      const monthsCount = civilMonthsBetween(startDate, recurrence.endDate);
      const history: IPaymentHistory[] = [];

      for (let i = 0; i < monthsCount; i++) {
        const paymentDate = addCivilMonths(startDate, i);
        history.push(this.createPaymentRecord(paymentDate, amount));
      }
      return history;
    }

    // Para transações fixas sem data final
    return [this.createPaymentRecord(startDate, amount)];
  }

  markAsPaid(paymentIndex: number, paidAt: Date = new Date()): Transaction {
    if (paymentIndex < 0 || paymentIndex >= this.paymentHistory.length) {
      return this;
    }

    const updatedHistory = [...this.paymentHistory];
    updatedHistory[paymentIndex] = {
      ...updatedHistory[paymentIndex],
      isPaid: true,
      paidAt,
    };

    return new Transaction({
      ...this,
      paymentHistory: updatedHistory,
    });
  }

  toJSON(): ITransaction {
    // Firestore não aceita campos com valor undefined, inclusive
    // aninhados (ex.: recurrence.endDate) — remove em profundidade.
    return stripUndefinedDeep({ ...this }) as unknown as ITransaction;
  }
}
