import { describe, expect, it } from "vitest";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { IPaymentHistory } from "@/domain/interfaces/transaction/IPaymentHistory";
import {
  installmentProgress,
  recurrenceMarker,
  transactionMetaParts,
  MetaTransaction,
} from "../transactionMeta";
const civil = (y: number, m: number, d: number) =>
  new Date(Date.UTC(y, m - 1, d));

const payment = (y: number, m: number, d: number): IPaymentHistory => ({
  isPaid: false,
  dueDate: civil(y, m, d),
  paidAt: null,
  amount: 100,
});

const base: MetaTransaction = {
  kind: TransactionKind.SIMPLE,
  type: TransactionTypes.WITHDRAW,
  recurrence: {},
  paymentHistory: [payment(2026, 12, 10)],
  dueDate: civil(2026, 12, 10),
};

const categoryName = "Moradia";

describe("recurrenceMarker", () => {
  it("marca transação fixa", () => {
    expect(recurrenceMarker({ ...base, kind: TransactionKind.FIXED })).toBe(
      "fixa"
    );
  });

  it("marca parcelada com a parcela atual da ocorrência", () => {
    const tx: MetaTransaction = {
      ...base,
      kind: TransactionKind.INSTALLMENT,
      recurrence: { installmentsCount: 5 },
      installmentsNumber: 4,
    };
    expect(recurrenceMarker(tx)).toBe("4/5");
  });

  it("deriva a parcela atual do mês do vencimento sem installmentsNumber", () => {
    const tx: MetaTransaction = {
      ...base,
      kind: TransactionKind.INSTALLMENT,
      recurrence: { installmentsCount: 5 },
      paymentHistory: [
        payment(2026, 9, 10),
        payment(2026, 10, 10),
        payment(2026, 11, 10),
        payment(2026, 12, 10),
        payment(2027, 1, 10),
      ],
    };
    expect(installmentProgress(tx)).toEqual({ current: 4, total: 5 });
    expect(recurrenceMarker(tx)).toBe("4/5");
  });

  it("usa o tamanho do histórico quando installmentsCount não foi gravado", () => {
    const tx: MetaTransaction = {
      ...base,
      kind: TransactionKind.INSTALLMENT,
      recurrence: {},
      paymentHistory: [
        payment(2026, 11, 10),
        payment(2026, 12, 10),
        payment(2027, 1, 10),
      ],
    };
    expect(recurrenceMarker(tx)).toBe("2/3");
  });

  it("reconhece parcelamento só pelo installmentsCount legado", () => {
    const tx: MetaTransaction = {
      ...base,
      recurrence: { installmentsCount: 3 },
      installmentsNumber: 2,
    };
    expect(recurrenceMarker(tx)).toBe("2/3");
  });

  it("não marca transação comum nem parcelamento de 1x", () => {
    expect(recurrenceMarker(base)).toBeNull();
    expect(
      recurrenceMarker({
        ...base,
        kind: TransactionKind.INSTALLMENT,
        recurrence: { installmentsCount: 1 },
      })
    ).toBeNull();
  });
});

describe("transactionMetaParts", () => {
  it("monta categoria | fixa, sem a conta", () => {
    expect(
      transactionMetaParts({ ...base, kind: TransactionKind.FIXED }, categoryName)
    ).toEqual(["Moradia", "fixa"]);
  });

  it("monta categoria | 4/5 para compra parcelada, sem o cartão", () => {
    const tx: MetaTransaction = {
      ...base,
      kind: TransactionKind.INSTALLMENT,
      creditCardId: "cc-demo",
      recurrence: { installmentsCount: 5 },
      installmentsNumber: 4,
    };
    expect(transactionMetaParts(tx, categoryName)).toEqual(["Moradia", "4/5"]);
  });

  it("transação comum mostra só a categoria", () => {
    expect(transactionMetaParts(base, categoryName)).toEqual(["Moradia"]);
  });

  it("transferência mostra só o rótulo (origem → destino fica no detalhe)", () => {
    const tx: MetaTransaction = {
      ...base,
      type: TransactionTypes.TRANSFER,
    };
    expect(transactionMetaParts(tx, "Sem categoria")).toEqual([
      "Transferência",
    ]);
  });

  it("categoria vazia não deixa parte em branco na linha", () => {
    expect(transactionMetaParts(base, "  ")).toEqual([]);
    expect(
      transactionMetaParts({ ...base, kind: TransactionKind.FIXED }, "")
    ).toEqual(["fixa"]);
  });
});
