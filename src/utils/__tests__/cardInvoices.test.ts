import { describe, expect, it } from "vitest";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { CardInvoiceResolver } from "../cardInvoices";

const USER = "user-1";
const due = (year: number, month: number, day = 15) =>
  new Date(Date.UTC(year, month - 1, day));

// Cartão do caso auditado: fecha dia 15, vence dia 25.
// Em 12/12/2026: fechado = 15/out→15/nov (2026-11),
// aberto = 15/nov→15/dez (2026-12), próximo = 2027-01.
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

function purchase(
  cardId: string,
  amount: number,
  date: Date,
  description = "Compra"
) {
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

describe("CardInvoiceResolver — ciclos futuros (C2)", () => {
  it("compra simples após o próximo fechamento ganha summary de ciclo futuro", () => {
    const card = makeCard();
    const future = purchase(card.id, 80, due(2026, 12, 20));
    const resolver = new CardInvoiceResolver([card], [future], TODAY);

    const summary = resolver.getCycleSummary(card.id, due(2026, 12, 20));
    expect(summary?.key).toBe("2027-01");
    expect(summary?.total).toBe(80);
    expect(summary?.remaining).toBe(80);
    expect(summary?.status).toBe("open");
    expect(resolver.listCycles(card.id).map((c) => c.key)).toContain("2027-01");
  });

  it("compra com ano errado (15/12/2027) aparece no ciclo 2028-01", () => {
    const card = makeCard();
    const typo = purchase(card.id, 120, due(2027, 12, 15));
    const resolver = new CardInvoiceResolver([card], [typo], TODAY);

    const summary = resolver.getCycleSummary(card.id, due(2027, 12, 15));
    expect(summary?.key).toBe("2028-01");
    expect(summary?.remaining).toBe(120);
  });

  it("parcelamento futuro expande até a última parcela", () => {
    const card = makeCard();
    const tx = installmentPurchase(card.id, 300, due(2026, 11, 20), 3);
    const resolver = new CardInvoiceResolver([card], [tx], TODAY);

    const keys = resolver.listCycles(card.id).map((c) => c.key);
    expect(keys).toEqual(["2026-12", "2027-01", "2027-02"]);
    for (const cycle of resolver.listCycles(card.id)) {
      expect(cycle.total).toBe(100);
      expect(cycle.remaining).toBe(100);
    }
  });

  it("resumos de ciclo aberto e última fechada", () => {
    const card = makeCard();
    const resolver = new CardInvoiceResolver([card], [], TODAY);
    expect(resolver.getOpenCycleSummary(card.id)?.key).toBe("2026-12");
    expect(resolver.getLastClosedCycleSummary(card.id)?.key).toBe("2026-11");
  });
});

describe("CardInvoiceResolver — ciclo pagável e pagamento parcial (C4)", () => {
  it("dívida antiga parcialmente paga continua sendo o ciclo pagável", () => {
    const card = makeCard();
    const october = purchase(card.id, 300, due(2026, 10, 20), "Compra outubro");
    const november = purchase(card.id, 50, due(2026, 11, 20), "Compra novembro");
    const partial = invoicePayment(card, 100, "2026-11", due(2026, 11, 25));

    const resolver = new CardInvoiceResolver(
      [card],
      [october, november, partial],
      TODAY
    );
    const payable = resolver.getPayableCycle(card.id);
    expect(payable?.key).toBe("2026-11");
    expect(payable?.remaining).toBe(200);
    expect(payable?.paid).toBe(100);
    expect(payable?.partiallyPaid).toBe(true);
  });

  it("quitando a dívida antiga, o pagável volta a ser a última fechada", () => {
    const card = makeCard();
    const october = purchase(card.id, 300, due(2026, 10, 20), "Compra outubro");
    const november = purchase(card.id, 50, due(2026, 11, 20), "Compra novembro");
    const pay1 = invoicePayment(card, 100, "2026-11", due(2026, 11, 25));
    const pay2 = invoicePayment(card, 200, "2026-11", due(2026, 12, 1));

    const resolver = new CardInvoiceResolver(
      [card],
      [october, november, pay1, pay2],
      TODAY
    );
    // O ciclo 2026-12 ainda está aberto (fecha 15/12): sem dívida
    // fechada, o pagável é a última fatura fechada, já quitada.
    const payable = resolver.getPayableCycle(card.id);
    expect(payable?.key).toBe("2026-11");
    expect(payable?.remaining).toBe(0);
    expect(payable?.status).toBe("paid");
  });
});

describe("CardInvoiceResolver — resíduo de arredondamento legado", () => {
  it("resíduo de 1 centavo com pagamento existente quita o ciclo", () => {
    const card = makeCard();
    // Caso real: total 438,50, pago 438,49 (parcelamento legado
    // somava 1 centavo a mais que a fatura paga ao banco).
    const compra = purchase(card.id, 438.5, due(2026, 6, 20), "Compra junho");
    const pagamento = invoicePayment(card, 438.49, "2026-07", due(2026, 7, 25));

    const resolver = new CardInvoiceResolver([card], [compra, pagamento], TODAY);
    const summary = resolver.getCycleSummary(card.id, due(2026, 6, 20));
    expect(summary?.remaining).toBe(0);
    expect(summary?.status).toBe("paid");
    expect(summary?.partiallyPaid).toBe(false);
    expect(summary?.paid).toBe(438.5);
    // E o ciclo pagável não trava no resíduo antigo.
    expect(resolver.getPayableCycle(card.id)?.key).not.toBe("2026-07");
  });

  it("total pequeno sem nenhum pagamento continua devedor", () => {
    const card = makeCard();
    const compra = purchase(card.id, 0.05, due(2026, 10, 20), "Compra pequena");

    const resolver = new CardInvoiceResolver([card], [compra], TODAY);
    const summary = resolver.getCycleSummary(card.id, due(2026, 10, 20));
    expect(summary?.remaining).toBe(0.05);
    expect(summary?.status).toBe("overdue");
  });

  it("resíduo acima da tolerância continua parcial", () => {
    const card = makeCard();
    const compra = purchase(card.id, 100, due(2026, 10, 20), "Compra outubro");
    const pagamento = invoicePayment(card, 99.5, "2026-11", due(2026, 11, 25));

    const resolver = new CardInvoiceResolver([card], [compra, pagamento], TODAY);
    const summary = resolver.getCycleSummary(card.id, due(2026, 10, 20));
    expect(summary?.remaining).toBe(0.5);
    expect(summary?.partiallyPaid).toBe(true);
  });
});
