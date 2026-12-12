
import { describe, expect, it } from "vitest";
import { Account } from "@/domain/entities/account/Account";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { User } from "@/domain/entities/user/User";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { InMemoryRepository } from "@/infra/repositories/InMemoryRepository";
import { InMemoryBatchWriter } from "@/infra/repositories/InMemoryBatchWriter";
import { PayerTransactionUseCase } from "../PayerTransactionUsecase";
import { RemoveTransactionUsecase } from "../RemoveTransactionUsecase";
import { EditTransactionUseCase, EditScope } from "../EditTransactionUseCase";
import { CreateTransactionUsecase } from "../CreateTransactionUsecase";
import { FilteredTransactionsListUsecase } from "../FilteredTransactionsListUsecase";
import { AnnualMetricsUsecase } from "../AnnualMetricsUsecase";
import { CalculateCategoryExpensesUsecase } from "../CalculateCategoryExpensesUsecase";
import { MetricsUsecase } from "@/domain/usecases/account/MetricsUsecase";
import { ProjectedBalanceUsecase } from "@/domain/usecases/account/ProjectedBalancedUsecase";
import { BalanceDiagnosticUsecase } from "@/domain/usecases/account/BalanceDiagnosticUsecase";
import { UpdateAccountUsecase } from "@/domain/usecases/account/UpdateAccountUsecase";
import { CreateAccountUsecase } from "@/domain/usecases/account/CreateAccountUsecase";
import { CardInvoiceResolver } from "@/utils/cardInvoices";

const USER = "user-1";
const due = (year: number, month: number, day = 15) =>
  new Date(Date.UTC(year, month - 1, day));

function makeWorld() {
  const txRepo = new InMemoryRepository<Transaction>("transactions");
  const accRepo = new InMemoryRepository<Account>("accounts");
  const userRepo = new InMemoryRepository<User>("users");
  const cardRepo = new InMemoryRepository<CreditCard>("credit_cards");
  const batch = new InMemoryBatchWriter([
    txRepo as InMemoryRepository<{ id: string }>,
    accRepo as InMemoryRepository<{ id: string }>,
    userRepo as InMemoryRepository<{ id: string }>,
    cardRepo as InMemoryRepository<{ id: string }>,
  ]);
  return { txRepo, accRepo, userRepo, cardRepo, batch };
}

async function seedUserAndAccount(
  w: ReturnType<typeof makeWorld>,
  balance = 1000
) {
  const account = Account.create({
    userId: USER,
    name: "Conta principal",
    balance,
    transactionsIds: [],
    updatedAt: new Date(),
  });
  await w.accRepo.save(account);
  const user = User.create({
    id: USER,
    name: "Usuário Teste",
    email: "teste@example.com",
    accountsIds: [account.id],
    categoriesIds: [],
  });
  await w.userRepo.save(user);
  return account;
}

function installment(accountId: string, overrides = {}) {
  return Transaction.create({
    userId: USER,
    type: TransactionTypes.WITHDRAW,
    kind: TransactionKind.INSTALLMENT,
    description: "Compra parcelada",
    amount: 1200,
    categoryId: "cat-1",
    accountId,
    dueDate: due(2026, 1),
    recurrence: { installmentsCount: 12 },
    ...overrides,
  });
}

describe("B6: atomicidade e idempotência do pagamento", () => {
  it("falha no commit não persiste saldo nem pagamento", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w);
    const tx = installment(account.id);
    await w.txRepo.save(tx);
    const payer = new PayerTransactionUseCase(w.txRepo, w.accRepo, w.batch, w.userRepo, w.cardRepo);

    w.batch.failNextCommit = true;
    await expect(payer.execute(USER, tx.id, 2026, 1, account.id, true)).rejects.toThrow();

    expect((await w.accRepo.findById(account.id))?.balance).toBe(1000);
    const stored = await w.txRepo.findById(tx.id);
    expect(stored?.paymentHistory[0].isPaid).toBe(false);
  });

  it("clique duplo com targetPaid não duplica o lançamento", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w);
    const tx = installment(account.id);
    await w.txRepo.save(tx);
    const payer = new PayerTransactionUseCase(w.txRepo, w.accRepo, w.batch, w.userRepo, w.cardRepo);

    await payer.execute(USER, tx.id, 2026, 1, account.id, true);
    await payer.execute(USER, tx.id, 2026, 1, account.id, true);

    expect((await w.accRepo.findById(account.id))?.balance).toBe(900);
  });
});

describe("B7: ocorrência fora de escopo no Payer", () => {
  it("rejeita pagar mês sem ocorrência", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w);
    const tx = installment(account.id, { recurrence: { installmentsCount: 3 }, amount: 300 });
    await w.txRepo.save(tx);
    const payer = new PayerTransactionUseCase(w.txRepo, w.accRepo, w.batch, w.userRepo, w.cardRepo);

    await expect(payer.execute(USER, tx.id, 2026, 9, account.id, true)).rejects.toThrow();
    expect((await w.accRepo.findById(account.id))?.balance).toBe(1000);
  });
});

describe("B4/B5: escopos de remoção", () => {
  it("B5: SIMPLE 'só este mês' deleta e reverte o pagamento", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w, 800);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.SIMPLE,
      description: "Despesa única",
      amount: 200,
      categoryId: "cat-1",
      accountId: account.id,
      dueDate: due(2026, 2),
      recurrence: {},
    });
    const paid = Transaction.fromData({
      ...tx,
      paymentHistory: tx.paymentHistory.map((p) => ({ ...p, isPaid: true, paidAt: due(2026, 2), paidAccountId: account.id })),
    });
    await w.txRepo.save(paid);
    const remove = new RemoveTransactionUsecase(w.txRepo, w.accRepo, w.batch, w.userRepo, w.cardRepo);

    await remove.execute(USER, tx.id, TransactionRemovalScope.CURRENT_MONTH, 2026, 2);

    expect(await w.txRepo.findById(tx.id)).toBeNull();
    expect((await w.accRepo.findById(account.id))?.balance).toBe(1000);
  });

  it("B4: escopo vale para cartão sem tocar saldo bancário", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w);
    const card = CreditCard.create({
      userId: USER, name: "Cartão teste", creditLimit: 5000, closingDay: 10, dueDay: 17, color: "#000", updatedAt: new Date(),
    });
    await w.cardRepo.save(card);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.INSTALLMENT,
      description: "Compra no cartão",
      amount: 600,
      categoryId: "cat-1",
      creditCardId: card.id,
      dueDate: due(2026, 1, 5),
      recurrence: { installmentsCount: 6 },
    });
    await w.txRepo.save(tx);
    const remove = new RemoveTransactionUsecase(w.txRepo, w.accRepo, w.batch, w.userRepo, w.cardRepo);

    await remove.execute(USER, tx.id, TransactionRemovalScope.CURRENT_MONTH, 2026, 2);

    const stored = await w.txRepo.findById(tx.id);
    expect(stored?.recurrence.excludedInstallments).toContain(2);
    expect((await w.accRepo.findById(account.id))?.balance).toBe(1000);
  });
});

describe("B8/B23: edição", () => {
  it("B8: 'daqui em diante' grava o total real do histórico", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w);
    const tx = installment(account.id);
    const paidFirst = Transaction.fromData({
      ...tx,
      paymentHistory: tx.paymentHistory.map((p, i) => i === 0 ? { ...p, isPaid: true, paidAt: due(2026, 1), paidAccountId: account.id } : p),
    });
    await w.txRepo.save(paidFirst);
    const edit = new EditTransactionUseCase(w.txRepo, w.accRepo, w.batch, w.userRepo, w.cardRepo);

    const updated = await edit.execute(USER, tx.id, { amount: 50 }, EditScope.AMOUNT_FORWARD, 2026, 2);

    // 100 (paga) + 11 x 50 = 650
    expect(updated.amount).toBe(650);
    expect(updated.paymentHistory[0].amount).toBe(100);
  });

  it("B23: editar mês futuro virtual de fixa materializa a ocorrência", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.FIXED,
      description: "Assinatura",
      amount: 40,
      categoryId: "cat-1",
      accountId: account.id,
      dueDate: due(2026, 1, 10),
      recurrence: {},
    });
    await w.txRepo.save(tx);
    const edit = new EditTransactionUseCase(w.txRepo, w.accRepo, w.batch, w.userRepo, w.cardRepo);

    const updated = await edit.execute(USER, tx.id, { amount: 55 }, EditScope.CURRENT_MONTH, 2026, 6);

    const june = updated.paymentHistory.find((p) => p.dueDate.getUTCFullYear() === 2026 && p.dueDate.getUTCMonth() === 5);
    expect(june?.amount).toBe(55);
  });

  it("B10: trocar a conta migra o saldo dos pagamentos feitos", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w, 900);
    const other = Account.create({ userId: USER, name: "Outra conta", balance: 500, transactionsIds: [], updatedAt: new Date() });
    await w.accRepo.save(other);
    const tx = installment(account.id);
    const paidFirst = Transaction.fromData({
      ...tx,
      paymentHistory: tx.paymentHistory.map((p, i) => i === 0 ? { ...p, isPaid: true, paidAt: due(2026, 1), paidAccountId: account.id } : p),
    });
    await w.txRepo.save(paidFirst);
    const edit = new EditTransactionUseCase(w.txRepo, w.accRepo, w.batch, w.userRepo, w.cardRepo);

    await edit.execute(USER, tx.id, { accountId: other.id }, EditScope.SINGLE);

    expect((await w.accRepo.findById(account.id))?.balance).toBe(1000);
    expect((await w.accRepo.findById(other.id))?.balance).toBe(400);
  });
});

describe("B12/B19: validação de valores e parcelas", () => {
  it.each([0, 2.5, 1000, Number.NaN])("rejeita installmentsCount inválido (%s)", (count) => {
    expect(() =>
      Transaction.create({
        userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.INSTALLMENT,
        description: "x", amount: 100, categoryId: "c", accountId: "a",
        dueDate: due(2026, 1), recurrence: { installmentsCount: count },
      })
    ).toThrow();
  });

  it("rejeita amount NaN e data inválida", () => {
    expect(() =>
      Transaction.create({
        userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.SIMPLE,
        description: "x", amount: Number.NaN, categoryId: "c", accountId: "a",
        dueDate: due(2026, 1), recurrence: {},
      })
    ).toThrow();
    expect(() =>
      Transaction.create({
        userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.SIMPLE,
        description: "x", amount: 10, categoryId: "c", accountId: "a",
        dueDate: new Date("invalid"), recurrence: {},
      })
    ).toThrow();
  });

  it("divisão de parcelamento é exata em centavos", () => {
    const tx = Transaction.create({
      userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.INSTALLMENT,
      description: "x", amount: 100, categoryId: "c", accountId: "a",
      dueDate: due(2026, 1), recurrence: { installmentsCount: 3 },
    });
    const amounts = tx.paymentHistory.map((p) => p.amount);
    expect(amounts).toEqual([33.33, 33.33, 33.34]);
    expect(amounts.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2);
  });
});

describe("B9/B22: fatura com vínculo explícito", () => {
  function cardWithPurchases() {
    const card = CreditCard.create({
      userId: USER, name: "Cartão teste", creditLimit: 5000, closingDay: 10, dueDay: 17, color: "#000", updatedAt: new Date(),
    });
    const purchase = Transaction.create({
      userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.SIMPLE,
      description: "Compra", amount: 300, categoryId: "cat-1", creditCardId: card.id,
      dueDate: due(2026, 1, 5), recurrence: {},
    });
    const payment = (amount: number, cycle: string, paid = true) => {
      const tx = Transaction.create({
        userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.SIMPLE,
        description: `Fatura ${card.name}`, amount, categoryId: "", accountId: "acc-1",
        invoiceCardId: card.id, invoiceCycle: cycle, dueDate: due(2026, 1, 15), recurrence: {},
      });
      return Transaction.fromData({
        ...tx,
        paymentHistory: tx.paymentHistory.map((p) => ({ ...p, isPaid: paid, paidAt: due(2026, 1, 15), paidAccountId: "acc-1" })),
      });
    };
    return { card, purchase, payment };
  }

  it("pagamento parcial não quita o ciclo", () => {
    const { card, purchase, payment } = cardWithPurchases();
    const resolver = new CardInvoiceResolver([card], [purchase, payment(100, "2026-01")], due(2026, 1, 20));
    const summary = resolver.getCycleSummary(card.id, due(2026, 1, 5));
    expect(summary?.remaining).toBe(200);
    expect(resolver.isResolved(card.id, due(2026, 1, 5))).toBe(false);
  });

  it("renomear o cartão não desvincula o pagamento explícito", () => {
    const { card, purchase, payment } = cardWithPurchases();
    const renamed = CreditCard.fromData({ ...card, name: "Nome novo" });
    const resolver = new CardInvoiceResolver([renamed], [purchase, payment(300, "2026-01")], due(2026, 1, 20));
    expect(resolver.isResolved(card.id, due(2026, 1, 5))).toBe(true);
  });

  it("dívida de ciclo antigo continua pagável (não some atrás da nova)", () => {
    const { card, purchase, payment } = cardWithPurchases();
    const febPurchase = Transaction.create({
      userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.SIMPLE,
      description: "Compra fev", amount: 50, categoryId: "cat-1", creditCardId: card.id,
      dueDate: due(2026, 2, 5), recurrence: {},
    });
    const resolver = new CardInvoiceResolver([card], [purchase, febPurchase], due(2026, 2, 20));
    const payable = resolver.getPayableCycle(card.id);
    expect(payable?.key).toBe("2026-01");
    expect(payable?.remaining).toBe(300);
    void payment;
  });
});

describe("B15/B16/B21/B24: métricas e projeção", () => {
  it("B15: projectedBalance soma o líquido pendente do mês", async () => {
    const account = Account.create({ userId: USER, name: "Conta", balance: 1000, transactionsIds: [], updatedAt: new Date() });
    const salary = Transaction.create({
      userId: USER, type: TransactionTypes.DEPOSIT, kind: TransactionKind.SIMPLE,
      description: "Salário", amount: 500, categoryId: "cat-1", accountId: account.id, dueDate: due(2026, 3), recurrence: {},
    });
    const bill = Transaction.create({
      userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.SIMPLE,
      description: "Conta de luz", amount: 200, categoryId: "cat-1", accountId: account.id, dueDate: due(2026, 3), recurrence: {},
    });
    const metrics = await new MetricsUsecase().execute([salary, bill], [account], 3, 2026);
    expect(metrics.projectedBalance).toBe(1300);
  });

  it("B16: gráfico anual respeita parcela excluída", async () => {
    const tx = installment("acc-1");
    const withExclusion = Transaction.fromData({
      ...tx, recurrence: { ...tx.recurrence, excludedInstallments: [2] },
    });
    const annual = await new AnnualMetricsUsecase().execute([withExclusion], 2026);
    expect(annual.expenses[0]).toBe(100);
    expect(annual.expenses[1]).toBe(0);
  });

  it("B21: gastos por categoria incluem compra de cartão", () => {
    const cardTx = Transaction.create({
      userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.SIMPLE,
      description: "Compra cartão", amount: 80, categoryId: "cat-1", creditCardId: "card-1",
      dueDate: due(2026, 3), recurrence: {},
    });
    const summary = new CalculateCategoryExpensesUsecase().execute(
      [cardTx], [{ id: "cat-1", name: "Mercado", userId: USER } as never], 2026, 3
    );
    expect(summary.totalExpenses).toBe(80);
  });

  it("B24: projeção usa o restante do ciclo, não o isPaid da compra", async () => {
    const card = CreditCard.create({
      userId: USER, name: "Cartão teste", creditLimit: 5000, closingDay: 10, dueDay: 17, color: "#000", updatedAt: new Date(),
    });
    const purchase = Transaction.create({
      userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.SIMPLE,
      description: "Compra", amount: 300, categoryId: "cat-1", creditCardId: card.id,
      dueDate: due(2026, 1, 5), recurrence: {},
    });
    const markedPaid = Transaction.fromData({
      ...purchase,
      paymentHistory: purchase.paymentHistory.map((p) => ({ ...p, isPaid: true, paidAt: due(2026, 1, 6) })),
    });
    const resolver = new CardInvoiceResolver([card], [markedPaid], due(2026, 1, 20));
    const projected = await new ProjectedBalanceUsecase().execute(
      [markedPaid], 1000, 2026, 1, resolver, due(2026, 1, 20)
    );
    expect(projected).toBe(700);
  });
});

describe("B17/B18: diagnóstico e filtro", () => {
  it("B17: ajuste de saldo gera lançamento e o diagnóstico fecha", async () => {
    const w = makeWorld();
    const user = User.create({
      id: USER, name: "Usuário Teste", email: "teste@example.com", accountsIds: [], categoriesIds: [],
    });
    await w.userRepo.save(user);
    const create = new CreateAccountUsecase(w.accRepo, w.userRepo, w.batch, w.txRepo);
    const account = await create.execute(USER, { name: "Conta principal", balance: 1000 });
    const update = new UpdateAccountUsecase(w.accRepo, w.userRepo, w.batch, w.txRepo);

    const updated = await update.execute(account.id, USER, { balance: 1250 });

    expect(updated.balance).toBe(1250);
    const txs = await w.txRepo.findAll();
    expect(txs.map((t) => t.description)).toEqual(
      expect.arrayContaining(["Saldo inicial", "Ajuste de saldo"])
    );
    const diag = new BalanceDiagnosticUsecase().execute([updated], txs);
    expect(diag[0].difference).toBe(0);
  });

  it("B18: 'vence hoje' não é vencido; mês inválido lança erro", async () => {
    const tx = Transaction.create({
      userId: USER, type: TransactionTypes.WITHDRAW, kind: TransactionKind.SIMPLE,
      description: "Vence hoje", amount: 50, categoryId: "cat-1", accountId: "acc-1",
      dueDate: due(2026, 3, 10), recurrence: {},
    });
    const filter = new FilteredTransactionsListUsecase();
    const overdue = await filter.execute([tx], "overdue", undefined, undefined, due(2026, 3, 10));
    expect(overdue).toHaveLength(0);
    await expect(filter.execute([tx], "all", 2026, 13)).rejects.toThrow();
  });
});

describe("B20 + propriedade (S3)", () => {
  it("transferência para conta inexistente não grava nada", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w);
    const create = new CreateTransactionUsecase(w.txRepo, w.accRepo, w.batch, undefined, w.cardRepo, w.userRepo);

    await expect(
      create.execute(USER, {
        type: TransactionTypes.TRANSFER, kind: TransactionKind.SIMPLE, amount: 100,
        accountId: account.id, targetAccountId: "nao-existe", dueDate: due(2026, 3),
        description: "Transferência", categoryId: "", recurrence: {},
      })
    ).rejects.toThrow();
    expect(await w.txRepo.findAll()).toHaveLength(0);
  });

  it("usuário B não paga transação do usuário A", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w);
    const tx = installment(account.id);
    await w.txRepo.save(tx);
    const payer = new PayerTransactionUseCase(w.txRepo, w.accRepo, w.batch, w.userRepo, w.cardRepo);

    await expect(payer.execute("user-2", tx.id, 2026, 1, account.id, true)).rejects.toThrow();
    expect((await w.accRepo.findById(account.id))?.balance).toBe(1000);
  });

  it("criar transação em conta de outro usuário é rejeitado", async () => {
    const w = makeWorld();
    const account = await seedUserAndAccount(w);
    const create = new CreateTransactionUsecase(w.txRepo, w.accRepo, w.batch, undefined, w.cardRepo, w.userRepo);

    await expect(
      create.execute("user-2", {
        type: TransactionTypes.WITHDRAW, kind: TransactionKind.SIMPLE, amount: 10,
        accountId: account.id, dueDate: due(2026, 3), description: "x", categoryId: "", recurrence: {},
      })
    ).rejects.toThrow();
    expect(await w.txRepo.findAll()).toHaveLength(0);
  });
});
