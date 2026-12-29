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
import { UpdateAccountUsecase } from "@/domain/usecases/account/UpdateAccountUsecase";
import { MetricsUsecase } from "@/domain/usecases/account/MetricsUsecase";
import { CalculateCategoryExpensesUsecase } from "../CalculateCategoryExpensesUsecase";
import { resolveSystemKind } from "../systemKind";
import { PayerTransactionUseCase } from "../PayerTransactionUsecase";
import {
  formatSignedMoneyInput,
  maskSignedMoneyInput,
  parseSignedMoneyInput,
} from "@/utils/money";

const USER = "user-1";
const due = (y: number, m: number, d = 25) => new Date(Date.UTC(y, m - 1, d));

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

/**
 * Cenário real do Humberto (29/12/2026): saldo gravado/real
 * -117,98; únicos pagos são dois ajustes legados sem categoria
 * (119 + 1.323) → calculado -1.442,00, diferença +1.324,02.
 */
async function seedHumberto(w: ReturnType<typeof makeWorld>) {
  const account = Account.create({
    userId: USER,
    name: "Conta",
    balance: -117.98,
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
      categoriesIds: ["cat-divida", "cat-venda"],
    })
  );
  const paid = (tx: Transaction) =>
    Transaction.fromData({
      ...tx,
      paymentHistory: tx.paymentHistory.map((p) => ({
        ...p,
        isPaid: true,
        paidAt: due(2026, 12),
        paidAccountId: account.id,
      })),
    });
  for (const amount of [119, 1323]) {
    await w.txRepo.save(
      paid(
        Transaction.create({
          userId: USER,
          type: TransactionTypes.WITHDRAW,
          kind: TransactionKind.SIMPLE,
          description: "Ajuste de saldo",
          amount,
          categoryId: "",
          accountId: account.id,
          dueDate: due(2026, 12),
          recurrence: {},
        })
      )
    );
  }
  await w.txRepo.save(
    Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.SIMPLE,
      description: "Parcela dívida",
      amount: 500,
      categoryId: "cat-divida",
      accountId: account.id,
      dueDate: due(2026, 12, 20),
      recurrence: {},
    })
  );
  await w.txRepo.save(
    Transaction.create({
      userId: USER,
      type: TransactionTypes.DEPOSIT,
      kind: TransactionKind.SIMPLE,
      description: "Venda",
      amount: 1000,
      categoryId: "cat-venda",
      accountId: account.id,
      dueDate: due(2026, 12, 22),
      recurrence: {},
    })
  );
  return account;
}

describe("systemKind: cenário -117,98 / -1.442,00 / +1.324,02", () => {
  it("ajuste legado sem categoria é sistema; comum sem categoria não", () => {
    expect(
      resolveSystemKind({
        categoryId: "",
        description: "Ajuste de saldo",
        type: TransactionTypes.WITHDRAW,
      })
    ).toBe("balance_adjustment");
    expect(
      resolveSystemKind({
        categoryId: "",
        description: "Mercado",
        type: TransactionTypes.WITHDRAW,
      })
    ).toBeUndefined();
    expect(
      resolveSystemKind({
        categoryId: "cat-1",
        description: "Ajuste de saldo",
        type: TransactionTypes.WITHDRAW,
      })
    ).toBeUndefined();
  });

  it("diagnóstico mostra calculado -1.442 e diferença +1.324,02", async () => {
    const w = makeWorld();
    const account = await seedHumberto(w);
    const [d] = new BalanceDiagnosticUsecase().execute(
      [account],
      await w.txRepo.findAll()
    );
    expect(d.storedBalance).toBe(-117.98);
    expect(d.calculatedBalance).toBe(-1442);
    expect(d.difference).toBe(1324.02);
    // Os "pagos sem ter" são os ajustes de sistema.
    expect(d.systemPaidCount).toBe(2);
    expect(d.systemPaidNet).toBe(-1442);
  });

  it("gastos por categoria e métricas excluem os ajustes de 1.442", async () => {
    const w = makeWorld();
    const account = await seedHumberto(w);
    const txs = await w.txRepo.findAll();
    const summary = new CalculateCategoryExpensesUsecase().execute(
      txs,
      [
        { id: "cat-divida", name: "Dívida" } as never,
        { id: "cat-venda", name: "venda" } as never,
      ],
      2026,
      12
    );
    expect(summary.totalExpenses).toBe(500);
    expect(summary.expenses.map((e) => e.categoryName)).toEqual(["Dívida"]);

    const metrics = await new MetricsUsecase().execute(
      txs,
      [account],
      12,
      2026
    );
    expect(metrics.balance).toBe(-117.98);
    expect(metrics.revenues).toBe(1000);
    expect(metrics.expenses).toBe(500);
  });

  it("reconciliação ledger cria +1.324,02 e mantém saldo real", async () => {
    const w = makeWorld();
    const account = await seedHumberto(w);
    const result = await new ReconcileAccountBalanceUsecase(
      w.accRepo,
      w.userRepo,
      w.txRepo,
      w.cardRepo,
      w.batch
    ).execute(USER, account.id, -117.98, "ledger");

    expect(result.reconciled).toBe(true);
    expect(result.difference).toBe(0);
    expect((await w.accRepo.findById(account.id))?.balance).toBe(-117.98);

    const entry = (await w.txRepo.findAll()).find(
      (t) => t.systemKind === "reconciliation"
    );
    expect(entry?.amount).toBe(1324.02);
    expect(entry?.type).toBe(TransactionTypes.DEPOSIT);
    expect(entry?.categoryId).toBe("");

    const fresh = (await w.accRepo.findById(account.id))!;
    const [d] = new BalanceDiagnosticUsecase().execute(
      [fresh],
      await w.txRepo.findAll()
    );
    expect(d.calculatedBalance).toBe(-117.98);
    expect(d.difference).toBe(0);

    // Idempotente: segunda vez não cria outro lançamento.
    const again = await new ReconcileAccountBalanceUsecase(
      w.accRepo,
      w.userRepo,
      w.txRepo,
      w.cardRepo,
      w.batch
    ).execute(USER, account.id, -117.98, "ledger");
    expect(again.reconciled).toBe(false);
    expect(
      (await w.txRepo.findAll()).filter(
        (t) => t.systemKind === "reconciliation"
      )
    ).toHaveLength(1);
  });

  it("ajustar saldo usa delta contra derivado e aceita negativo", async () => {
    const w = makeWorld();
    const account = await seedHumberto(w);
    // Saldo real continua -117,98: delta = -117,98 - (-1.442) =
    // +1.324,02 (antes, contra o cache, delta zero e a divergência
    // ficava para sempre).
    const updated = await new UpdateAccountUsecase(
      w.accRepo,
      w.userRepo,
      w.batch,
      w.txRepo
    ).execute(account.id, USER, { balance: -117.98 });
    expect(updated.balance).toBe(-117.98);
    const adjustment = (await w.txRepo.findAll()).find(
      (t) => t.systemKind === "balance_adjustment"
    );
    expect(adjustment?.amount).toBe(1324.02);
    const [d] = new BalanceDiagnosticUsecase().execute(
      [updated],
      await w.txRepo.findAll()
    );
    expect(d.difference).toBe(0);
  });

  it("reconciliar para zero quando nada foi resolvido de verdade", async () => {
    const w = makeWorld();
    const account = await seedHumberto(w);
    const result = await new ReconcileAccountBalanceUsecase(
      w.accRepo,
      w.userRepo,
      w.txRepo,
      w.cardRepo,
      w.batch
    ).execute(USER, account.id, -117.98, "ledger", 0);
    expect(result.reconciled).toBe(true);
    expect((await w.accRepo.findById(account.id))?.balance).toBe(0);
    const entry = (await w.txRepo.findAll()).find(
      (t) => t.systemKind === "reconciliation"
    );
    expect(entry?.amount).toBe(1442);
    // Nenhuma transação real apagada.
    expect(await w.txRepo.findAll()).toHaveLength(5);
    const fresh = (await w.accRepo.findById(account.id))!;
    const [d] = new BalanceDiagnosticUsecase().execute(
      [fresh],
      await w.txRepo.findAll()
    );
    expect(d.calculatedBalance).toBe(0);
    expect(d.difference).toBe(0);
  });

  it("toggle não desmarca lançamento de sistema", async () => {
    const w = makeWorld();
    const account = await seedHumberto(w);
    const adjustment = (await w.txRepo.findAll()).find(
      (t) => t.description === "Ajuste de saldo"
    )!;
    const payer = new PayerTransactionUseCase(
      w.txRepo,
      w.accRepo,
      w.batch,
      w.userRepo,
      w.cardRepo
    );
    await expect(
      payer.execute(USER, adjustment.id, 2026, 12, account.id, false)
    ).rejects.toThrow(/sistema/);
  });

  it("máscara de saldo preserva sinal", () => {
    expect(maskSignedMoneyInput("-11798")).toBe("-117,98");
    expect(formatSignedMoneyInput(-117.98)).toBe("-117,98");
    expect(parseSignedMoneyInput("-117,98")).toBe(-117.98);
    expect(parseSignedMoneyInput("117,98")).toBe(117.98);
  });
});
