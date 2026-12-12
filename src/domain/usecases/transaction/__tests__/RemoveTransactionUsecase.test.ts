import { describe, expect, it } from "vitest";
import { Account } from "@/domain/entities/account/Account";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { InMemoryRepository } from "@/infra/repositories/InMemoryRepository";
import { InMemoryBatchWriter } from "@/infra/repositories/InMemoryBatchWriter";
import { RemoveTransactionUsecase } from "../RemoveTransactionUsecase";

// Meio-dia UTC evita viradas de mês por fuso nos testes.
const due = (year: number, month: number, day = 15) =>
  new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

function buildInstallment(params: {
  type?: TransactionTypes;
  total?: number;
  installments?: number;
  paidIndices?: number[];
  accountId: string;
}) {
  const tx = Transaction.create({
    userId: "user-1",
    type: params.type ?? TransactionTypes.WITHDRAW,
    kind: TransactionKind.INSTALLMENT,
    description: "Compra parcelada",
    amount: params.total ?? 1200,
    categoryId: "cat-1",
    accountId: params.accountId,
    dueDate: due(2026, 1),
    recurrence: { installmentsCount: params.installments ?? 12 },
  });

  const paid = new Set(params.paidIndices ?? []);
  return Transaction.fromData({
    ...tx,
    paymentHistory: tx.paymentHistory.map((p, i) =>
      paid.has(i)
        ? { ...p, isPaid: true, paidAt: due(2026, 1), paidAccountId: params.accountId }
        : p
    ),
  });
}

async function setup(tx: Transaction, balance: number) {
  const transactionRepository = new InMemoryRepository<Transaction>("transactions");
  const accountRepository = new InMemoryRepository<Account>("accounts");
  const batch = new InMemoryBatchWriter([
    transactionRepository as InMemoryRepository<{ id: string }>,
    accountRepository as InMemoryRepository<{ id: string }>,
  ]);
  const account = Account.create({
    userId: "user-1",
    name: "Conta teste",
    balance,
    transactionsIds: [tx.id],
    updatedAt: new Date(),
  });
  await accountRepository.save(account);
  // A transação precisa apontar para a conta criada acima.
  const linked = Transaction.fromData({
    ...tx,
    accountId: account.id,
    paymentHistory: tx.paymentHistory.map((p) =>
      p.isPaid ? { ...p, paidAccountId: account.id } : p
    ),
  });
  await transactionRepository.save(linked);
  return {
    account,
    transactionRepository,
    accountRepository,
    usecase: new RemoveTransactionUsecase(
      transactionRepository,
      accountRepository,
      batch
    ),
    txId: linked.id,
  };
}

describe("RemoveTransactionUsecase — B1: remover parcela paga reverte só a parcela", () => {
  it("reverte o valor da parcela (R$ 100), não o total do parcelamento (R$ 1.200)", async () => {
    // Parcelamento de 12x R$ 100; parcela de fevereiro (índice 1) paga.
    // Saldo após o pagamento: 1000 - 100 = 900.
    const tx = buildInstallment({ accountId: "pending", paidIndices: [1] });
    const { account, accountRepository, transactionRepository, usecase, txId } =
      await setup(tx, 900);

    await usecase.execute("user-1", txId, TransactionRemovalScope.CURRENT_MONTH, 2026, 2);

    const updatedAccount = await accountRepository.findById(account.id);
    expect(updatedAccount?.balance).toBe(1000);

    const updatedTx = await transactionRepository.findById(txId);
    expect(updatedTx?.recurrence.excludedInstallments).toContain(2);
  });

  it("não mexe no saldo ao remover parcela não paga", async () => {
    const tx = buildInstallment({ accountId: "pending", paidIndices: [] });
    const { account, accountRepository, usecase, txId } = await setup(tx, 1000);

    await usecase.execute("user-1", txId, TransactionRemovalScope.CURRENT_MONTH, 2026, 3);

    const updatedAccount = await accountRepository.findById(account.id);
    expect(updatedAccount?.balance).toBe(1000);
  });
});

describe("RemoveTransactionUsecase — B2: 'daqui em diante' preserva a reversão ao deletar", () => {
  it("remover a partir do primeiro mês devolve os valores pagos e deleta a transação", async () => {
    // Jan e Fev pagos (2x R$ 100). Saldo: 1000 - 200 = 800.
    const tx = buildInstallment({ accountId: "pending", paidIndices: [0, 1] });
    const { account, accountRepository, transactionRepository, usecase, txId } =
      await setup(tx, 800);

    await usecase.execute(
      "user-1",
      txId,
      TransactionRemovalScope.FROM_MONTH_ONWARD,
      2026,
      1
    );

    const updatedAccount = await accountRepository.findById(account.id);
    expect(updatedAccount?.balance).toBe(1000);
    expect(updatedAccount?.transactionsIds).not.toContain(txId);
    expect(await transactionRepository.findById(txId)).toBeNull();
  });

  it("remover a partir de março encerra a recorrência e reverte só março em diante", async () => {
    // Jan, Fev e Mar pagos. Saldo: 1000 - 300 = 700.
    const tx = buildInstallment({ accountId: "pending", paidIndices: [0, 1, 2] });
    const { account, accountRepository, transactionRepository, usecase, txId } =
      await setup(tx, 700);

    await usecase.execute(
      "user-1",
      txId,
      TransactionRemovalScope.FROM_MONTH_ONWARD,
      2026,
      3
    );

    const updatedAccount = await accountRepository.findById(account.id);
    // Só março (R$ 100) é revertido.
    expect(updatedAccount?.balance).toBe(800);

    const updatedTx = await transactionRepository.findById(txId);
    expect(updatedTx).not.toBeNull();
    expect(updatedTx?.recurrence.endDate).toBeDefined();
  });
});
