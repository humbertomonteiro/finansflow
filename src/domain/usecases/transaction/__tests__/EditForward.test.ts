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
import { findOccurrence } from "../occurrences";
import {
  EditScope,
  EditTransactionUseCase,
  editAccountDeltas,
  planTransactionEdit,
} from "../EditTransactionUseCase";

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

async function seed(w: ReturnType<typeof makeWorld>) {
  const main = Account.create({
    userId: USER,
    name: "Conta principal",
    balance: 0,
    transactionsIds: [],
    updatedAt: new Date(),
  });
  const other = Account.create({
    userId: USER,
    name: "Outra conta",
    balance: 0,
    transactionsIds: [],
    updatedAt: new Date(),
  });
  await w.accRepo.save(main);
  await w.accRepo.save(other);
  await w.userRepo.save(
    User.create({
      id: USER,
      name: "Usuario Teste",
      email: "teste@example.com",
      accountsIds: [main.id, other.id],
      categoriesIds: [],
    })
  );
  return { main, other };
}

function editUseCase(w: ReturnType<typeof makeWorld>) {
  return new EditTransactionUseCase(
    w.txRepo,
    w.accRepo,
    w.batch,
    w.userRepo,
    w.cardRepo
  );
}

/** Marca meses (1-12) como resolvidos e ajusta o saldo gravado. */
async function payMonths(
  w: ReturnType<typeof makeWorld>,
  tx: Transaction,
  months: number[],
  accountId: string
) {
  const paid = Transaction.fromData({
    ...tx,
    paymentHistory: tx.paymentHistory.map((p) =>
      months.includes(p.dueDate.getUTCMonth() + 1)
        ? { ...p, isPaid: true, paidAt: p.dueDate, paidAccountId: accountId }
        : p
    ),
  });
  await w.txRepo.save(paid);
  const total = paid.paymentHistory
    .filter((p) => p.isPaid)
    .reduce((sum, p) => sum + p.amount, 0);
  const account = Account.fromData((await w.accRepo.findById(accountId))!);
  const signed =
    tx.type === TransactionTypes.DEPOSIT ? total : -total;
  await w.accRepo.save(
    account.update({ balance: account.balance + signed })
  );
  return paid;
}

async function expectDiagnosticZero(
  w: ReturnType<typeof makeWorld>,
  accountIds: string[]
) {
  const accounts = [];
  for (const id of accountIds) accounts.push((await w.accRepo.findById(id))!);
  const results = new BalanceDiagnosticUsecase().execute(
    accounts,
    await w.txRepo.findAll()
  );
  for (const result of results) {
    expect(result.difference, result.accountName).toBe(0);
  }
}

describe("edição FORWARD: desta ocorrência em diante", () => {
  it("parcela: split preserva anteriores e move resolvida de conta/data/valor sem duplicar", async () => {
    const w = makeWorld();
    const { main, other } = await seed(w);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.INSTALLMENT,
      description: "Notebook",
      amount: 600,
      categoryId: "cat-1",
      accountId: main.id,
      dueDate: due(2026, 1, 10),
      recurrence: { installmentsCount: 6 },
    });
    // Jan e fev resolvidos na conta principal; março também já
    // resolvido, mas vai mudar de conta, dia e valor.
    await payMonths(w, tx, [1, 2, 3], main.id);
    expect((await w.accRepo.findById(main.id))?.balance).toBe(-300);

    const updated = await editUseCase(w).execute(
      USER,
      tx.id,
      { accountId: other.id, dueDate: due(2026, 3, 20), amount: 120 },
      EditScope.FORWARD,
      2026,
      3
    );

    const all = await w.txRepo.findAll();
    expect(all).toHaveLength(2);
    const original = all.find((t) => t.id === tx.id)!;
    const next = all.find((t) => t.id === updated.id)!;

    // Histórico anterior intacto na original, encerrada em fev.
    expect(original.paymentHistory.map((p) => p.dueDate.getUTCMonth() + 1)).toEqual([1, 2]);
    expect(original.accountId).toBe(main.id);
    expect(original.amount).toBe(200);
    expect(findOccurrence(original, 2026, 3)).toBeNull();

    // Nova série mar–jun, dia 20, outra conta, 120/mês.
    expect(next.id).not.toBe(tx.id);
    expect(next.accountId).toBe(other.id);
    expect(next.paymentHistory.map((p) => p.dueDate.getUTCMonth() + 1)).toEqual([3, 4, 5, 6]);
    expect(next.paymentHistory.every((p) => p.dueDate.getUTCDate() === 20)).toBe(true);
    expect(next.paymentHistory.every((p) => p.amount === 120)).toBe(true);
    expect(next.amount).toBe(480);
    expect(next.recurrence.installmentsCount).toBe(4);
    // Março resolvido migrou de conta no ledger.
    expect(next.paymentHistory[0].isPaid).toBe(true);
    expect(next.paymentHistory[0].paidAccountId).toBe(other.id);

    // Sem duplicar ocorrência: 6 meses, um por mês.
    const months = all.flatMap((t) =>
      t.paymentHistory.map((p) => p.dueDate.getUTCMonth() + 1)
    );
    expect(months.sort()).toEqual([1, 2, 3, 4, 5, 6]);

    // Saldos: principal fica com jan+fev (-200); outra assume mar (-120).
    expect((await w.accRepo.findById(main.id))?.balance).toBe(-200);
    expect((await w.accRepo.findById(other.id))?.balance).toBe(-120);
    await expectDiagnosticZero(w, [main.id, other.id]);
  });

  it("fixa: split mantém passado virtual, exclusão futura e muda conta/dia", async () => {
    const w = makeWorld();
    const { main, other } = await seed(w);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.FIXED,
      description: "Aluguel",
      amount: 1000,
      categoryId: "cat-1",
      accountId: main.id,
      dueDate: due(2026, 1, 5),
      recurrence: { excludedFixeds: [{ year: 2026, month: 5 }] },
    });
    await payMonths(w, tx, [1], main.id);

    const updated = await editUseCase(w).execute(
      USER,
      tx.id,
      { accountId: other.id, dueDate: due(2026, 3, 15) },
      EditScope.FORWARD,
      2026,
      3
    );

    const all = await w.txRepo.findAll();
    expect(all).toHaveLength(2);
    const original = all.find((t) => t.id === tx.id)!;
    const next = all.find((t) => t.id === updated.id)!;

    // Passado virtual continua existindo na original até fev.
    expect(findOccurrence(original, 2026, 2)?.dueDate.getUTCDate()).toBe(5);
    expect(findOccurrence(original, 2026, 3)).toBeNull();
    // Nova série a partir de março, dia 15, outra conta.
    expect(findOccurrence(next, 2026, 3)?.dueDate.getUTCDate()).toBe(15);
    expect(findOccurrence(next, 2026, 4)?.dueDate.getUTCDate()).toBe(15);
    // Exclusão de maio acompanhou a nova série.
    expect(findOccurrence(next, 2026, 5)).toBeNull();
    expect(next.accountId).toBe(other.id);

    // Nenhuma resolvida mudou de conta: saldos intactos.
    expect((await w.accRepo.findById(main.id))?.balance).toBe(-1000);
    expect((await w.accRepo.findById(other.id))?.balance).toBe(0);
    await expectDiagnosticZero(w, [main.id, other.id]);
  });

  it("mês de origem: vale para a série toda sem dividir", async () => {
    const w = makeWorld();
    const { main, other } = await seed(w);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.DEPOSIT,
      kind: TransactionKind.INSTALLMENT,
      description: "Empréstimo",
      amount: 300,
      categoryId: "cat-1",
      accountId: main.id,
      dueDate: due(2026, 1, 10),
      recurrence: { installmentsCount: 3 },
    });
    await payMonths(w, tx, [1], main.id);

    const updated = await editUseCase(w).execute(
      USER,
      tx.id,
      { accountId: other.id, dueDate: due(2026, 1, 25) },
      EditScope.FORWARD,
      2026,
      1
    );

    expect(updated.id).toBe(tx.id);
    expect(await w.txRepo.findAll()).toHaveLength(1);
    expect(updated.accountId).toBe(other.id);
    expect(updated.paymentHistory.every((p) => p.dueDate.getUTCDate() === 25)).toBe(true);
    expect((await w.accRepo.findById(main.id))?.balance).toBe(0);
    expect((await w.accRepo.findById(other.id))?.balance).toBe(100);
    await expectDiagnosticZero(w, [main.id, other.id]);
  });

  it("data fora do mês escolhido é rejeitada (não duplica ocorrência)", async () => {
    const w = makeWorld();
    const { main } = await seed(w);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.INSTALLMENT,
      description: "Notebook",
      amount: 600,
      categoryId: "cat-1",
      accountId: main.id,
      dueDate: due(2026, 1, 10),
      recurrence: { installmentsCount: 6 },
    });
    await w.txRepo.save(tx);

    await expect(
      editUseCase(w).execute(
        USER,
        tx.id,
        { dueDate: due(2026, 4, 10) },
        EditScope.FORWARD,
        2026,
        3
      )
    ).rejects.toThrow(/só o dia/);
    expect(await w.txRepo.findAll()).toHaveLength(1);
  });

  it("preview de deltas mostra antes/depois por conta sem gravar", async () => {
    const w = makeWorld();
    const { main, other } = await seed(w);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.INSTALLMENT,
      description: "Notebook",
      amount: 600,
      categoryId: "cat-1",
      accountId: main.id,
      dueDate: due(2026, 1, 10),
      recurrence: { installmentsCount: 6 },
    });
    const paid = await payMonths(w, tx, [1, 2, 3], main.id);

    const parts = planTransactionEdit(
      paid,
      { accountId: other.id, amount: 120 },
      EditScope.FORWARD,
      2026,
      3
    );
    const deltas = editAccountDeltas(paid, parts);
    expect(deltas).toContainEqual({ accountId: main.id, delta: 100 });
    expect(deltas).toContainEqual({ accountId: other.id, delta: -120 });
    // Preview não grava nada.
    expect(await w.txRepo.findAll()).toHaveLength(1);
    expect((await w.accRepo.findById(main.id))?.balance).toBe(-300);
  });
});

describe("edição ALL e CURRENT_MONTH com resolvidas", () => {
  it("toda a série: valor/data/conta recalculam saldos das resolvidas", async () => {
    const w = makeWorld();
    const { main, other } = await seed(w);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.INSTALLMENT,
      description: "Notebook",
      amount: 600,
      categoryId: "cat-1",
      accountId: main.id,
      dueDate: due(2026, 1, 10),
      recurrence: { installmentsCount: 6 },
    });
    await payMonths(w, tx, [1, 2], main.id);

    const updated = await editUseCase(w).execute(
      USER,
      tx.id,
      { accountId: other.id, dueDate: due(2026, 1, 20), amount: 720 },
      EditScope.ALL
    );

    expect(updated.paymentHistory.every((p) => p.amount === 120)).toBe(true);
    expect(updated.paymentHistory.every((p) => p.dueDate.getUTCDate() === 20)).toBe(true);
    expect((await w.accRepo.findById(main.id))?.balance).toBe(0);
    expect((await w.accRepo.findById(other.id))?.balance).toBe(-240);
    await expectDiagnosticZero(w, [main.id, other.id]);
  });

  it("simples resolvida: mudar valor, data e conta recalcula", async () => {
    const w = makeWorld();
    const { main, other } = await seed(w);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.DEPOSIT,
      kind: TransactionKind.SIMPLE,
      description: "Venda",
      amount: 500,
      categoryId: "cat-1",
      accountId: main.id,
      dueDate: due(2026, 2, 10),
      recurrence: {},
    });
    await payMonths(w, tx, [2], main.id);

    const updated = await editUseCase(w).execute(
      USER,
      tx.id,
      { accountId: other.id, dueDate: due(2026, 3, 5), amount: 450 },
      EditScope.ALL
    );

    expect(updated.amount).toBe(450);
    expect(updated.paymentHistory[0].amount).toBe(450);
    expect(updated.paymentHistory[0].dueDate.getUTCMonth()).toBe(2);
    expect((await w.accRepo.findById(main.id))?.balance).toBe(0);
    expect((await w.accRepo.findById(other.id))?.balance).toBe(450);
    await expectDiagnosticZero(w, [main.id, other.id]);
  });

  it("ocorrência resolvida: editar só o valor do mês recalcula o saldo", async () => {
    const w = makeWorld();
    const { main } = await seed(w);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.INSTALLMENT,
      description: "Notebook",
      amount: 600,
      categoryId: "cat-1",
      accountId: main.id,
      dueDate: due(2026, 1, 10),
      recurrence: { installmentsCount: 6 },
    });
    await payMonths(w, tx, [1, 2], main.id);

    await editUseCase(w).execute(
      USER,
      tx.id,
      { amount: 80 },
      EditScope.CURRENT_MONTH,
      2026,
      2
    );

    expect((await w.accRepo.findById(main.id))?.balance).toBe(-180);
    await expectDiagnosticZero(w, [main.id]);
  });
});

describe("transferência e cartão preservam as regras", () => {
  it("transferência: trocar origem a partir do mês move os dois lados", async () => {
    const w = makeWorld();
    const { main, other } = await seed(w);
    const third = Account.create({
      userId: USER,
      name: "Terceira conta",
      balance: 0,
      transactionsIds: [],
      updatedAt: new Date(),
    });
    await w.accRepo.save(third);
    const tx = Transaction.create({
      userId: USER,
      type: TransactionTypes.TRANSFER,
      kind: TransactionKind.FIXED,
      description: "Reserva",
      amount: 200,
      categoryId: "",
      accountId: main.id,
      targetAccountId: other.id,
      dueDate: due(2026, 1, 5),
      recurrence: {},
    });
    const paid = Transaction.fromData({
      ...tx,
      paymentHistory: [
        { isPaid: true, dueDate: due(2026, 1, 5), paidAt: due(2026, 1, 5), amount: 200 },
        { isPaid: true, dueDate: due(2026, 2, 5), paidAt: due(2026, 2, 5), amount: 200 },
      ],
    });
    await w.txRepo.save(paid);
    await w.accRepo.save(
      Account.fromData((await w.accRepo.findById(main.id))!).update({ balance: -400 })
    );
    await w.accRepo.save(
      Account.fromData((await w.accRepo.findById(other.id))!).update({ balance: 400 })
    );

    await editUseCase(w).execute(
      USER,
      tx.id,
      { accountId: third.id },
      EditScope.FORWARD,
      2026,
      2
    );

    // Jan continua saindo da principal; fev passa a sair da terceira.
    expect((await w.accRepo.findById(main.id))?.balance).toBe(-200);
    expect((await w.accRepo.findById(third.id))?.balance).toBe(-200);
    expect((await w.accRepo.findById(other.id))?.balance).toBe(400);
    await expectDiagnosticZero(w, [main.id, other.id, third.id]);
  });

  it("cartão: data a partir do mês sem tocar saldo; conta de origem rejeitada", async () => {
    const w = makeWorld();
    const { main, other } = await seed(w);
    const card = CreditCard.create({
      userId: USER,
      name: "Cartão teste",
      creditLimit: 5000,
      closingDay: 10,
      dueDay: 17,
      color: "#000",
      updatedAt: new Date(),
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

    const updated = await editUseCase(w).execute(
      USER,
      tx.id,
      { dueDate: due(2026, 3, 12) },
      EditScope.FORWARD,
      2026,
      3
    );
    expect(updated.paymentHistory.every((p) => p.dueDate.getUTCDate() === 12)).toBe(true);
    expect((await w.accRepo.findById(main.id))?.balance).toBe(0);

    await expect(
      editUseCase(w).execute(
        USER,
        updated.id,
        { accountId: other.id },
        EditScope.FORWARD,
        2026,
        3
      )
    ).rejects.toThrow(/cartão não tem conta de origem/);
  });
});
