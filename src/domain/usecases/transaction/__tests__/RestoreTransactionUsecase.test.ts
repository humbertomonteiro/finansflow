import { describe, expect, it } from "vitest";
import { Account } from "@/domain/entities/account/Account";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { InMemoryRepository } from "@/infra/repositories/InMemoryRepository";
import { InMemoryBatchWriter } from "@/infra/repositories/InMemoryBatchWriter";
import { RemoveTransactionUsecase } from "../RemoveTransactionUsecase";
import { RestoreTransactionUsecase } from "../RestoreTransactionUsecase";

// Meio-dia UTC evita viradas de mês por fuso nos testes.
const due = (year: number, month: number, day = 15) =>
  new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

function setup() {
  const transactionRepository = new InMemoryRepository<Transaction>(
    "transactions"
  );
  const accountRepository = new InMemoryRepository<Account>("accounts");
  const batch = new InMemoryBatchWriter([
    transactionRepository as InMemoryRepository<{ id: string }>,
    accountRepository as InMemoryRepository<{ id: string }>,
  ]);
  return {
    transactionRepository,
    accountRepository,
    remove: new RemoveTransactionUsecase(
      transactionRepository,
      accountRepository,
      batch
    ),
    restore: new RestoreTransactionUsecase(
      transactionRepository,
      accountRepository,
      batch
    ),
  };
}

async function saveAccount(
  accountRepository: InMemoryRepository<Account>,
  balance: number,
  transactionsIds: string[] = []
) {
  const account = Account.create({
    userId: "user-1",
    name: "Conta teste",
    balance,
    transactionsIds,
    updatedAt: new Date(),
  });
  await accountRepository.save(account);
  return account;
}

describe("RestoreTransactionUsecase — desfazer exclusão", () => {
  it("apagar despesa paga e desfazer restaura transação, saldo e vínculo", async () => {
    const { transactionRepository, accountRepository, remove, restore } =
      setup();
    const account = await saveAccount(accountRepository, 650);

    const tx = Transaction.create({
      userId: "user-1",
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.SIMPLE,
      description: "Mercado",
      amount: 350,
      categoryId: "cat-1",
      accountId: account.id,
      dueDate: due(2026, 12, 10),
      recurrence: {},
    });
    const paidTx = Transaction.fromData({
      ...tx,
      paymentHistory: tx.paymentHistory.map((p) => ({
        ...p,
        isPaid: true,
        paidAt: due(2026, 12, 10),
        paidAccountId: account.id,
      })),
    });
    await transactionRepository.save(paidTx);
    await accountRepository.save(account.addTransaction(tx.id));

    const removed = await remove.execute(
      "user-1",
      tx.id,
      TransactionRemovalScope.ALL
    );
    expect(await transactionRepository.findById(tx.id)).toBeNull();
    expect((await accountRepository.findById(account.id))?.balance).toBe(1000);

    await restore.execute("user-1", removed.undo!);

    const restoredTx = await transactionRepository.findById(tx.id);
    expect(restoredTx?.description).toBe("Mercado");
    expect(restoredTx?.paymentHistory[0].isPaid).toBe(true);
    const restoredAccount = await accountRepository.findById(account.id);
    expect(restoredAccount?.balance).toBe(650);
    expect(restoredAccount?.transactionsIds).toContain(tx.id);
  });

  it("apagar compra de cartão e desfazer restaura sem tocar saldo de conta", async () => {
    const { transactionRepository, accountRepository, remove, restore } =
      setup();
    const account = await saveAccount(accountRepository, 1000);

    const tx = Transaction.create({
      userId: "user-1",
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.SIMPLE,
      description: "Compra cartão",
      amount: 200,
      categoryId: "cat-1",
      creditCardId: "card-1",
      dueDate: due(2026, 12, 5),
      recurrence: {},
    });
    await transactionRepository.save(tx);

    const removed = await remove.execute(
      "user-1",
      tx.id,
      TransactionRemovalScope.ALL
    );
    expect(await transactionRepository.findById(tx.id)).toBeNull();

    await restore.execute("user-1", removed.undo!);

    const restoredTx = await transactionRepository.findById(tx.id);
    expect(restoredTx?.creditCardId).toBe("card-1");
    expect((await accountRepository.findById(account.id))?.balance).toBe(1000);
  });

  it("desfazer exclusão de ocorrência restaura a parcela e o saldo", async () => {
    const { transactionRepository, accountRepository, remove, restore } =
      setup();
    const account = await saveAccount(accountRepository, 900);

    const tx = Transaction.create({
      userId: "user-1",
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.INSTALLMENT,
      description: "Parcelada",
      amount: 1200,
      categoryId: "cat-1",
      accountId: account.id,
      dueDate: due(2026, 1),
      recurrence: { installmentsCount: 12 },
    });
    const paidTx = Transaction.fromData({
      ...tx,
      paymentHistory: tx.paymentHistory.map((p, i) =>
        i === 1
          ? { ...p, isPaid: true, paidAt: due(2026, 2), paidAccountId: account.id }
          : p
      ),
    });
    await transactionRepository.save(paidTx);
    await accountRepository.save(account.addTransaction(tx.id));

    const removed = await remove.execute(
      "user-1",
      tx.id,
      TransactionRemovalScope.CURRENT_MONTH,
      2026,
      2
    );
    expect((await accountRepository.findById(account.id))?.balance).toBe(1000);
    expect(
      (await transactionRepository.findById(tx.id))?.recurrence
        .excludedInstallments
    ).toContain(2);

    await restore.execute("user-1", removed.undo!);

    expect((await accountRepository.findById(account.id))?.balance).toBe(900);
    expect(
      (await transactionRepository.findById(tx.id))?.recurrence
        .excludedInstallments ?? []
    ).not.toContain(2);
  });

  it("desfazer duas vezes não reaplica o saldo (proteção contra clique duplo)", async () => {
    const { transactionRepository, accountRepository, remove, restore } =
      setup();
    const account = await saveAccount(accountRepository, 650);

    const tx = Transaction.create({
      userId: "user-1",
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.SIMPLE,
      description: "Mercado",
      amount: 350,
      categoryId: "cat-1",
      accountId: account.id,
      dueDate: due(2026, 12, 10),
      recurrence: {},
    });
    const paidTx = Transaction.fromData({
      ...tx,
      paymentHistory: tx.paymentHistory.map((p) => ({
        ...p,
        isPaid: true,
        paidAt: due(2026, 12, 10),
        paidAccountId: account.id,
      })),
    });
    await transactionRepository.save(paidTx);
    await accountRepository.save(account.addTransaction(tx.id));

    const removed = await remove.execute(
      "user-1",
      tx.id,
      TransactionRemovalScope.ALL
    );
    await restore.execute("user-1", removed.undo!);
    await expect(restore.execute("user-1", removed.undo!)).rejects.toThrow(
      "já foi desfeita"
    );
    // Saldo debitado uma única vez.
    expect((await accountRepository.findById(account.id))?.balance).toBe(650);
  });

  it("restaura mesmo quando o get do documento apagado retorna permission-denied (regras owner-only)", async () => {
    const { transactionRepository, accountRepository, remove, restore } =
      setup();
    const account = await saveAccount(accountRepository, 650);

    const tx = Transaction.create({
      userId: "user-1",
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.SIMPLE,
      description: "Mercado",
      amount: 350,
      categoryId: "cat-1",
      accountId: account.id,
      dueDate: due(2026, 12, 10),
      recurrence: {},
    });
    const paidTx = Transaction.fromData({
      ...tx,
      paymentHistory: tx.paymentHistory.map((p) => ({
        ...p,
        isPaid: true,
        paidAt: due(2026, 12, 10),
        paidAccountId: account.id,
      })),
    });
    await transactionRepository.save(paidTx);
    await accountRepository.save(account.addTransaction(tx.id));

    const removed = await remove.execute(
      "user-1",
      tx.id,
      TransactionRemovalScope.ALL
    );

    // Simula as regras publicadas: get em documento inexistente
    // avalia resource.data sobre null e nega com permission-denied.
    const originalFindById = transactionRepository.findById.bind(
      transactionRepository
    );
    transactionRepository.findById = async (id: string) => {
      const found = await originalFindById(id);
      if (!found) {
        const error = new Error("Missing or insufficient permissions.") as Error & {
          code?: string;
        };
        error.code = "permission-denied";
        throw error;
      }
      return found;
    };

    await restore.execute("user-1", removed.undo!);
    expect((await accountRepository.findById(account.id))?.balance).toBe(650);
  });

  it("desfazer transferência restaura os dois saldos e o vínculo", async () => {
    const { transactionRepository, accountRepository, remove, restore } =
      setup();
    const source = await saveAccount(accountRepository, 700);
    const target = await saveAccount(accountRepository, 300);

    const tx = Transaction.create({
      userId: "user-1",
      type: TransactionTypes.TRANSFER,
      kind: TransactionKind.SIMPLE,
      description: "Transferência",
      amount: 300,
      categoryId: "cat-transfer",
      accountId: source.id,
      targetAccountId: target.id,
      dueDate: due(2026, 12, 1),
      recurrence: {},
    });
    const paidTx = Transaction.fromData({
      ...tx,
      paymentHistory: tx.paymentHistory.map((p) => ({
        ...p,
        isPaid: true,
        paidAt: due(2026, 12, 1),
        paidAccountId: source.id,
      })),
    });
    await transactionRepository.save(paidTx);
    await accountRepository.save(source.addTransaction(tx.id));

    const removed = await remove.execute(
      "user-1",
      tx.id,
      TransactionRemovalScope.ALL
    );
    expect((await accountRepository.findById(source.id))?.balance).toBe(1000);
    expect((await accountRepository.findById(target.id))?.balance).toBe(0);

    await restore.execute("user-1", removed.undo!);

    expect((await accountRepository.findById(source.id))?.balance).toBe(700);
    expect((await accountRepository.findById(target.id))?.balance).toBe(300);
    expect(
      (await accountRepository.findById(source.id))?.transactionsIds
    ).toContain(tx.id);
    expect(await transactionRepository.findById(tx.id)).not.toBeNull();
  });
});
