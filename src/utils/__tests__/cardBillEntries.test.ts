import { describe, expect, it } from "vitest";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import {
  CardInvoiceResolver,
  getCycleForDate,
} from "../cardInvoices";
import {
  committedForCard,
  cyclePeriodLabel,
  entriesForCycle,
  fmtCivilDate,
  installmentProgress,
} from "../cardBillEntries";

const USER = "user-1";
const due = (year: number, month: number, day = 15) =>
  new Date(Date.UTC(year, month - 1, day));

// Fecha dia 15, vence dia 25; hoje = 12/12/2026.
const TODAY = due(2026, 12, 12);

function makeCard() {
  return CreditCard.create({
    userId: USER,
    name: "Cartão teste",
    creditLimit: 1500,
    closingDay: 15,
    dueDay: 25,
    color: "#000",
    updatedAt: new Date(),
  });
}

function purchase(cardId: string, amount: number, date: Date, description = "Compra") {
  return Transaction.create({
    userId: USER,
    type: TransactionTypes.WITHDRAW,
    kind: TransactionKind.SIMPLE,
    description,
    amount,
    categoryId: "cat-1",
    creditCardId: cardId,
    dueDate: date,
    recurrence: {},
  });
}

function installmentPurchase(cardId: string, amount: number, date: Date, count: number) {
  return Transaction.create({
    userId: USER,
    type: TransactionTypes.WITHDRAW,
    kind: TransactionKind.INSTALLMENT,
    description: "Compra parcelada",
    amount,
    categoryId: "cat-1",
    creditCardId: cardId,
    dueDate: date,
    recurrence: { installmentsCount: count },
  });
}

function invoicePayment(
  card: ReturnType<typeof makeCard>,
  amount: number,
  cycle: string,
  paidOn: Date
) {
  const tx = Transaction.create({
    userId: USER,
    type: TransactionTypes.WITHDRAW,
    kind: TransactionKind.SIMPLE,
    description: `Fatura ${card.name}`,
    amount,
    categoryId: "",
    accountId: "acc-1",
    invoiceCardId: card.id,
    invoiceCycle: cycle,
    dueDate: paidOn,
    recurrence: {},
  });
  return Transaction.fromData({
    ...tx,
    paymentHistory: tx.paymentHistory.map((p) => ({
      ...p,
      isPaid: true,
      paidAt: paidOn,
      paidAccountId: "acc-1",
    })),
  });
}

describe("entriesForCycle (C1/C2)", () => {
  it("lista lançamentos de ciclo futuro", () => {
    const card = makeCard();
    const future = purchase(card.id, 80, due(2026, 12, 20), "Compra futura");
    const cycle = getCycleForDate(card, due(2026, 12, 20));

    const entries = entriesForCycle([future], card.id, cycle);
    expect(entries).toHaveLength(1);
    expect(entries[0].txId).toBe(future.id);
    expect(entries[0].amount).toBe(80);
  });

  it("respeita parcela excluída e fecha com o total do resolver", () => {
    const card = makeCard();
    const tx = installmentPurchase(card.id, 300, due(2026, 10, 20), 3);
    const withExclusion = Transaction.fromData({
      ...tx,
      recurrence: { ...tx.recurrence, excludedInstallments: [2] },
    });
    const resolver = new CardInvoiceResolver([card], [withExclusion], TODAY);

    // Parcela 2 (20/11, ciclo 2026-12) excluída: ciclo sem lançamentos.
    const december = getCycleForDate(card, due(2026, 11, 20));
    expect(entriesForCycle([withExclusion], card.id, december)).toHaveLength(0);

    // Soma dos lançamentos = total do summary em cada ciclo.
    for (const cycle of resolver.listCycles(card.id)) {
      const sum = entriesForCycle([withExclusion], card.id, cycle).reduce(
        (s, e) => s + e.amount,
        0
      );
      expect(sum).toBeCloseTo(cycle.total, 2);
    }
  });
});

describe("entriesForCycle — fixa virtual (consistência com o resolver)", () => {
  it("fixa aparece no ciclo aberto, mas não gera lançamento em ciclo futuro", () => {
    const card = makeCard();
    const fixed = Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.FIXED,
      description: "Assinatura",
      amount: 30,
      categoryId: "cat-1",
      creditCardId: card.id,
      dueDate: due(2026, 10, 20),
      recurrence: {},
    });
    const resolver = new CardInvoiceResolver([card], [fixed], TODAY);

    const openCycle = getCycleForDate(card, TODAY);
    const openEntries = entriesForCycle([fixed], card.id, openCycle, TODAY);
    expect(openEntries).toHaveLength(1);
    expect(openEntries[0].amount).toBe(30);

    // Ciclo 2027-02 (15/jan→15/fev): a ocorrência de janeiro da fixa
    // é virtual futura — fora do resolver e fora dos lançamentos.
    const futureCycle = getCycleForDate(card, due(2027, 2, 10));
    expect(entriesForCycle([fixed], card.id, futureCycle, TODAY)).toHaveLength(0);
    expect(
      resolver.getCycleSummary(card.id, due(2027, 2, 10))?.total
    ).toBe(0);
  });
});

describe("committedForCard (C5)", () => {
  it("soma dívida fechada + ciclo aberto + ciclo futuro", () => {
    const card = makeCard();
    const txs = [
      purchase(card.id, 300, due(2026, 10, 20), "Outubro"),
      purchase(card.id, 50, due(2026, 11, 20), "Novembro"),
      purchase(card.id, 80, due(2026, 12, 20), "Futura"),
    ];
    const resolver = new CardInvoiceResolver([card], txs, TODAY);
    expect(committedForCard(resolver, card.id)).toBe(430);
  });

  it("pagamento parcial libera só o valor pago", () => {
    const card = makeCard();
    const txs = [
      purchase(card.id, 300, due(2026, 10, 20), "Outubro"),
      purchase(card.id, 50, due(2026, 11, 20), "Novembro"),
      purchase(card.id, 80, due(2026, 12, 20), "Futura"),
      invoicePayment(card, 100, "2026-11", due(2026, 11, 25)),
    ];
    const resolver = new CardInvoiceResolver([card], txs, TODAY);
    expect(committedForCard(resolver, card.id)).toBe(330);
  });
});

describe("installmentProgress (C6)", () => {
  it("parcela quitada pela fatura paga; parcial não quita", () => {
    const card = makeCard();
    const tx = installmentPurchase(card.id, 300, due(2026, 10, 20), 3);
    // Parcelas: 20/10 (2026-11), 20/11 (2026-12), 20/12 (2027-01).
    const payNovember = invoicePayment(card, 100, "2026-11", due(2026, 11, 25));
    const partialDecember = invoicePayment(card, 40, "2026-12", due(2026, 12, 10));

    const resolver = new CardInvoiceResolver(
      [card],
      [tx, payNovember, partialDecember],
      TODAY
    );
    const progress = installmentProgress(tx, resolver);
    expect(progress.total).toBe(3);
    expect(progress.paidCount).toBe(1);
    expect(progress.currentInstallment).toBe(2);
    expect(progress.remaining).toBe(2);
    expect(progress.endDate?.toISOString()).toBe(due(2026, 12, 20).toISOString());
  });

  it("parcela paga diretamente conta como quitada", () => {
    const card = makeCard();
    const tx = installmentPurchase(card.id, 200, due(2026, 10, 20), 2);
    const marked = Transaction.fromData({
      ...tx,
      paymentHistory: tx.paymentHistory.map((p, i) =>
        i === 0 ? { ...p, isPaid: true, paidAt: due(2026, 10, 21) } : p
      ),
    });
    const resolver = new CardInvoiceResolver([card], [marked], TODAY);
    const progress = installmentProgress(marked, resolver);
    expect(progress.paidCount).toBe(1);
    expect(progress.currentInstallment).toBe(2);
  });
});

describe("rótulos de ciclo (C3)", () => {
  it("cyclePeriodLabel mostra o período do ciclo", () => {
    const card = makeCard();
    const closed = getCycleForDate(card, due(2026, 10, 20));
    expect(cyclePeriodLabel(closed)).toBe("15/out → 15/nov");
  });

  it("fmtCivilDate não desloca o dia pelo fuso", () => {
    expect(fmtCivilDate(due(2026, 12, 25))).toBe("25/dez");
  });
});
