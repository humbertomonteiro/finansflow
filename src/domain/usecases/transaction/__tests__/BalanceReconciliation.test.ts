import { describe, expect, it } from "vitest";
import { Account } from "@/domain/entities/account/Account";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { User } from "@/domain/entities/user/User";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { InMemoryBatchWriter } from "@/infra/repositories/InMemoryBatchWriter";
import { InMemoryRepository } from "@/infra/repositories/InMemoryRepository";
import { BalanceDiagnosticUsecase } from "@/domain/usecases/account/BalanceDiagnosticUsecase";
import { ReconcileAccountBalanceUsecase } from "@/domain/usecases/account/ReconcileAccountBalanceUsecase";
import { PayerTransactionUseCase } from "../PayerTransactionUsecase";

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

async function seed(w: ReturnType<typeof makeWorld>, balance = 0) {
  const account = Account.create({
    userId: USER,
    name: "Conta principal",
    balance,
    transactionsIds: [],
    updatedAt: new Date(),
  });
  await w.accRepo.save(account);
  await w.userRepo.save(
    User.create({
      id: USER,
      name: "Usuario Teste",
      email: "teste@example.com",
      accountsIds: [account.id],
      categoriesIds: [],
    })
  );
  return account;
}

function simple(
  accountId: string,
  amount: number,
  type: TransactionTypes = TransactionTypes.DEPOSIT,
  overrides: Record<string, unknown> = {}
) {
  return Transaction.create({
    userId: USER,
    type,
    kind: TransactionKind.SIMPLE,
    description: `tx ${amount}`,
    amount,
    categoryId: "cat-1",
    accountId,
    dueDate: due(2026, 1),
    recurrence: {},
    ...overrides,
  });
}

async function diagnostic(w: ReturnType<typeof makeWorld>, accountId: string) {
  const account = (await w.accRepo.findById(accountId))!;
  const [result] = new BalanceDiagnosticUsecase().execute(
    [account],
    await w.txRepo.findAll()
  );
  return result;
}

describe("saldo: toggles concorrentes não se sobrescrevem", () => {
  it("marcar tudo recebido e desmarcar tudo em lote fecha no ledger", async () => {
    const w = makeWorld();
    const account = await seed(w);
    const txs = [100, 200, 300].map((amount) => simple(account.id, amount));
    for (const tx of txs) await w.txRepo.save(tx);
    const payer = new PayerTransactionUseCase(
      w.txRepo,
      w.accRepo,
      w.batch,
      w.userRepo,
      w.cardRepo
    );

    // "Resolver todos" em paralelo: antes gravava só o último ajuste.
    await Promise.all(
      txs.map((tx) => payer.execute(USER, tx.id, 2026, 1, account.id, true))
    );
    expect((await w.accRepo.findById(account.id))?.balance).toBe(600);
    expect((await diagnostic(w, account.id)).difference).toBe(0);

    await Promise.all(
      txs.map((tx) => payer.execute(USER, tx.id, 2026, 1, account.id, false))
    );
    expect((await w.accRepo.findById(account.id))?.balance).toBe(0);
    expect((await diagnostic(w, account.id)).difference).toBe(0);
  });

  it("repetir marcar/desmarcar várias vezes nunca acumula erro", async () => {
    const w = makeWorld();
    const account = await seed(w, 50);
    const opening = simple(account.id, 50);
    await w.txRepo.save(
      Transaction.fromData({
        ...opening,
        description: "Saldo inicial",
        paymentHistory: opening.paymentHistory.map((p) => ({
          ...p,
          isPaid: true,
          paidAt: due(2026, 1),
          paidAccountId: account.id,
        })),
      })
    );
    const income = simple(account.id, 100);
    const expense = simple(account.id, 30, TransactionTypes.WITHDRAW);
    await w.txRepo.save(income);
    await w.txRepo.save(expense);
    const payer = new PayerTransactionUseCase(
      w.txRepo,
      w.accRepo,
      w.batch,
      w.userRepo,
      w.cardRepo
    );

    for (let round = 0; round < 5; round++) {
      await Promise.all([
        payer.execute(USER, income.id, 2026, 1, account.id, true),
        payer.execute(USER, expense.id, 2026, 1, account.id, true),
      ]);
      expect((await w.accRepo.findById(account.id))?.balance).toBe(120);
      await Promise.all([
        payer.execute(USER, income.id, 2026, 1, account.id, false),
        payer.execute(USER, expense.id, 2026, 1, account.id, false),
      ]);
      expect((await w.accRepo.findById(account.id))?.balance).toBe(50);
    }
    expect((await diagnostic(w, account.id)).difference).toBe(0);
  });

  it("mesma ocorrência em paralelo com targetPaid é idempotente", async () => {
    const w = makeWorld();
    const account = await seed(w);
    const tx = simple(account.id, 100);
    await w.txRepo.save(tx);
    const payer = new PayerTransactionUseCase(
      w.txRepo,
      w.accRepo,
      w.batch,
      w.userRepo,
      w.cardRepo
    );

    await Promise.all([
      payer.execute(USER, tx.id, 2026, 1, account.id, true),
      payer.execute(USER, tx.id, 2026, 1, account.id, true),
      payer.execute(USER, tx.id, 2026, 1, account.id, true),
    ]);
    expect((await w.accRepo.findById(account.id))?.balance).toBe(100);

    await Promise.all([
      payer.execute(USER, tx.id, 2026, 1, account.id, false),
      payer.execute(USER, tx.id, 2026, 1, account.id, false),
    ]);
    expect((await w.accRepo.findById(account.id))?.balance).toBe(0);
  });
});

describe("diagnóstico: ledger derivado espelha o toggle", () => {
  it("compra no cartão marcada paga não entra; fatura paga entra", async () => {
    const w = makeWorld();
    const account = await seed(w, 700);
    const purchase = simple(account.id, 300, TransactionTypes.WITHDRAW, {
      creditCardId: "card-1",
    });
    await w.txRepo.save(
      Transaction.fromData({
        ...purchase,
        paymentHistory: purchase.paymentHistory.map((p) => ({
          ...p,
          isPaid: true,
          paidAt: due(2026, 1),
          paidAccountId: account.id,
        })),
      })
    );
    const invoice = simple(account.id, 300, TransactionTypes.WITHDRAW, {
      invoiceCardId: "card-1",
      invoiceCycle: "2026-01",
    });
    await w.txRepo.save(
      Transaction.fromData({
        ...invoice,
        paymentHistory: invoice.paymentHistory.map((p) => ({
          ...p,
          isPaid: true,
          paidAt: due(2026, 1),
          paidAccountId: account.id,
        })),
      })
    );
    const opening = simple(account.id, 1000);
    await w.txRepo.save(
      Transaction.fromData({
        ...opening,
        paymentHistory: opening.paymentHistory.map((p) => ({
          ...p,
          isPaid: true,
          paidAt: due(2026, 1),
          paidAccountId: account.id,
        })),
      })
    );

    const result = await diagnostic(w, account.id);
    expect(result.calculatedBalance).toBe(700);
    expect(result.difference).toBe(0);
  });

  it("duplicidade do mesmo mês e pagamento após endDate contam uma/zero vez", async () => {
    const w = makeWorld();
    const account = await seed(w, 100);
    const tx = simple(account.id, 100);
    const paidEntry = {
      ...tx.paymentHistory[0],
      isPaid: true,
      paidAt: due(2026, 1),
      paidAccountId: account.id,
    };
    await w.txRepo.save(
      Transaction.fromData({
        ...tx,
        paymentHistory: [paidEntry, { ...paidEntry }],
      })
    );
    const fixed = Transaction.create({
      userId: USER,
      type: TransactionTypes.DEPOSIT,
      kind: TransactionKind.FIXED,
      description: "fixa encerrada",
      amount: 40,
      categoryId: "cat-1",
      accountId: account.id,
      dueDate: due(2026, 1, 10),
      recurrence: { endDate: due(2026, 1, 31) },
    });
    await w.txRepo.save(
      Transaction.fromData({
        ...fixed,
        paymentHistory: [
          {
            isPaid: true,
            dueDate: due(2026, 2, 10),
            paidAt: due(2026, 2, 10),
            amount: 40,
            paidAccountId: account.id,
          },
        ],
      })
    );

    const result = await diagnostic(w, account.id);
    expect(result.calculatedBalance).toBe(100);
    expect(result.difference).toBe(0);
  });
});

describe("reconciliação do cache com o ledger", () => {
  it("corrige cache divergente sem criar lançamento e é idempotente", async () => {
    const w = makeWorld();
    // Cache corrompido: só o último toggle antigo sobreviveu (300).
    const account = await seed(w, 300);
    for (const amount of [100, 200, 300]) {
      const tx = simple(account.id, amount);
      await w.txRepo.save(
        Transaction.fromData({
          ...tx,
          paymentHistory: tx.paymentHistory.map((p) => ({
            ...p,
            isPaid: true,
            paidAt: due(2026, 1),
            paidAccountId: account.id,
          })),
        })
      );
    }
    const reconcile = new ReconcileAccountBalanceUsecase(
      w.accRepo,
      w.userRepo,
      w.txRepo,
      w.cardRepo,
      w.batch
    );

    const result = await reconcile.execute(USER, account.id, 300);
    expect(result.reconciled).toBe(true);
    expect(result.calculatedBalance).toBe(600);
    expect((await w.accRepo.findById(account.id))?.balance).toBe(600);
    // Nenhum lançamento novo: o ledger já tinha a verdade.
    expect(await w.txRepo.findAll()).toHaveLength(3);
    expect((await diagnostic(w, account.id)).difference).toBe(0);

    const again = await reconcile.execute(USER, account.id, 600);
    expect(again.reconciled).toBe(false);
    expect((await w.accRepo.findById(account.id))?.balance).toBe(600);
  });

  it("cenário Humberto: calculado zero, gravado 1324,02, corrigir zera sem lançamento", async () => {
    const w = makeWorld();
    // Ajustes apagados, nada resolvido: o calculado é zero e só o
    // cache ficou com 1324,02 fantasma.
    const account = await seed(w, 1324.02);
    const pending = simple(account.id, 500, TransactionTypes.WITHDRAW);
    await w.txRepo.save(pending);

    const before = await diagnostic(w, account.id);
    expect(before.calculatedBalance).toBe(0);
    expect(before.storedBalance).toBe(1324.02);
    expect(before.difference).toBe(1324.02);

    const reconcile = new ReconcileAccountBalanceUsecase(
      w.accRepo,
      w.userRepo,
      w.txRepo,
      w.cardRepo,
      w.batch
    );
    const result = await reconcile.execute(USER, account.id, 1324.02, "cache");
    expect(result.reconciled).toBe(true);
    expect((await w.accRepo.findById(account.id))?.balance).toBe(0);
    // Nenhuma transação criada: corrigir o cache não vira lançamento.
    expect(await w.txRepo.findAll()).toHaveLength(1);
    expect((await diagnostic(w, account.id)).difference).toBe(0);
  });

  it("trava otimista: saldo mudou desde o diagnóstico, não grava", async () => {
    const w = makeWorld();
    const account = await seed(w, 300);
    const tx = simple(account.id, 600);
    await w.txRepo.save(
      Transaction.fromData({
        ...tx,
        paymentHistory: tx.paymentHistory.map((p) => ({
          ...p,
          isPaid: true,
          paidAt: due(2026, 1),
          paidAccountId: account.id,
        })),
      })
    );
    const reconcile = new ReconcileAccountBalanceUsecase(
      w.accRepo,
      w.userRepo,
      w.txRepo,
      w.cardRepo,
      w.batch
    );

    await expect(reconcile.execute(USER, account.id, 999)).rejects.toThrow(
      /Recalcule/
    );
    expect((await w.accRepo.findById(account.id))?.balance).toBe(300);
  });
});
