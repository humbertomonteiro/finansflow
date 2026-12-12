import { describe, expect, it } from "vitest";
import { Account } from "@/domain/entities/account/Account";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { InMemoryRepository } from "@/infra/repositories/InMemoryRepository";
import { InMemoryBatchWriter } from "@/infra/repositories/InMemoryBatchWriter";
import { SettleInstallmentsUseCase } from "../SettleInstallmentsUseCase";

const due = (year: number, month: number, day = 15) =>
  new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

function buildInstallment(params: {
  type?: TransactionTypes;
  total?: number;
  installments?: number;
  paidIndices?: number[];
}) {
  const tx = Transaction.create({
    userId: "user-1",
    type: params.type ?? TransactionTypes.WITHDRAW,
    kind: TransactionKind.INSTALLMENT,
    description: "Compra parcelada",
    amount: params.total ?? 1200,
    categoryId: "cat-1",
    accountId: "acc-original",
    dueDate: due(2026, 1),
    recurrence: { installmentsCount: params.installments ?? 12 },
  });

  const paid = new Set(params.paidIndices ?? []);
  return Transaction.fromData({
    ...tx,
    paymentHistory: tx.paymentHistory.map((p, i) =>
      paid.has(i) ? { ...p, isPaid: true, paidAt: due(2026, 1) } : p
    ),
  });
}

async function setup(tx: Transaction, balance = 5000) {
  const transactionRepository = new InMemoryRepository<Transaction>("transactions");
  const accountRepository = new InMemoryRepository<Account>("accounts");
  const batch = new InMemoryBatchWriter([
    transactionRepository as InMemoryRepository<{ id: string }>,
    accountRepository as InMemoryRepository<{ id: string }>,
  ]);
  const account = Account.create({
    userId: "user-1",
    name: "Conta pagadora",
    balance,
    transactionsIds: [],
    updatedAt: new Date(),
  });
  await accountRepository.save(account);
  await transactionRepository.save(tx);
  return {
    account,
    transactionRepository,
    accountRepository,
    batch,
    usecase: new SettleInstallmentsUseCase(
      transactionRepository,
      accountRepository,
      batch
    ),
    txId: tx.id,
  };
}

describe("SettleInstallmentsUseCase — B3: validar antes de escrever", () => {
  it.each([0, -50, Number.NaN])(
    "rejeita valor de quitação inválido (%s) sem alterar a transação original",
    async (invalidAmount) => {
      const tx = buildInstallment({ paidIndices: [0, 1] });
      const { account, transactionRepository, accountRepository, usecase, txId } =
        await setup(tx);

      await expect(
        usecase.execute("user-1", txId, invalidAmount, account.id)
      ).rejects.toThrow();

      const original = await transactionRepository.findById(txId);
      expect(original?.recurrence.excludedInstallments ?? []).toEqual([]);
      expect(original?.recurrence.endDate).toBeUndefined();
      // Nenhuma transação de quitação foi criada.
      expect(await transactionRepository.findAll()).toHaveLength(1);
      const updatedAccount = await accountRepository.findById(account.id);
      expect(updatedAccount?.balance).toBe(5000);
    }
  );

  it("rejeita conta pagadora inexistente sem apagar as parcelas", async () => {
    const tx = buildInstallment({ paidIndices: [0] });
    const { transactionRepository, usecase, txId } = await setup(tx);

    await expect(usecase.execute("user-1", txId, 1000, "conta-inexistente")).rejects.toThrow();

    const original = await transactionRepository.findById(txId);
    expect(original?.recurrence.excludedInstallments ?? []).toEqual([]);
    expect(original?.recurrence.endDate).toBeUndefined();
    expect(await transactionRepository.findAll()).toHaveLength(1);
  });

  it("se a escrita na conta falhar no meio, não deixa estado parcial", async () => {
    const tx = buildInstallment({ paidIndices: [0] });
    const { account, transactionRepository, accountRepository, batch, usecase, txId } =
      await setup(tx);

    batch.failNextCommit = true;

    await expect(usecase.execute("user-1", txId, 1100, account.id)).rejects.toThrow();

    const original = await transactionRepository.findById(txId);
    expect(original?.recurrence.excludedInstallments ?? []).toEqual([]);
    expect(original?.recurrence.endDate).toBeUndefined();
    // A transação de quitação criada no caminho foi desfeita.
    expect(await transactionRepository.findAll()).toHaveLength(1);
    const updatedAccount = await accountRepository.findById(account.id);
    expect(updatedAccount?.balance).toBe(5000);
  });
});

describe("SettleInstallmentsUseCase — B3: respeitar o tipo original", () => {
  it("quitação de despesa debita a conta e marca as parcelas restantes como excluídas", async () => {
    const tx = buildInstallment({ paidIndices: [0, 1] });
    const { account, transactionRepository, accountRepository, usecase, txId } =
      await setup(tx);

    const { settlementTx } = await usecase.execute("user-1", txId, 950, account.id);

    expect(settlementTx.type).toBe(TransactionTypes.WITHDRAW);
    expect(settlementTx.paymentHistory[0].isPaid).toBe(true);

    const updatedAccount = await accountRepository.findById(account.id);
    expect(updatedAccount?.balance).toBe(4050);

    const original = await transactionRepository.findById(txId);
    expect(original?.recurrence.excludedInstallments).toHaveLength(10);
  });

  it("quitação de receita credita a conta (não vira despesa)", async () => {
    const tx = buildInstallment({
      type: TransactionTypes.DEPOSIT,
      paidIndices: [0],
    });
    const { account, accountRepository, usecase, txId } = await setup(tx);

    const { settlementTx } = await usecase.execute("user-1", txId, 1100, account.id);

    expect(settlementTx.type).toBe(TransactionTypes.DEPOSIT);
    const updatedAccount = await accountRepository.findById(account.id);
    expect(updatedAccount?.balance).toBe(6100);
  });
});
