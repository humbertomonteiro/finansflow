import { describe, expect, it } from "vitest";
import { Account } from "@/domain/entities/account/Account";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { InMemoryRepository } from "@/infra/repositories/InMemoryRepository";
import { InMemoryBatchWriter } from "@/infra/repositories/InMemoryBatchWriter";
import { assertNoUndefinedDeep } from "@/utils/firestoreData";
import { CreateTransactionUsecase } from "../CreateTransactionUsecase";

const due = (year: number, month: number, day = 15) =>
  new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

describe("CreateTransactionUsecase", () => {
  it("cria transação simples sem endDate sem enviar undefined ao Firestore", async () => {
    const transactionRepository = new InMemoryRepository<Transaction>(
      "transactions"
    );
    const accountRepository = new InMemoryRepository<Account>("accounts");
    const batch = new InMemoryBatchWriter([
      transactionRepository as InMemoryRepository<{ id: string }>,
      accountRepository as InMemoryRepository<{ id: string }>,
    ]);

    const account = Account.create({
      userId: "user-1",
      name: "Conta teste",
      balance: 1000,
      transactionsIds: [],
      updatedAt: new Date(),
    });
    await accountRepository.save(account);

    const usecase = new CreateTransactionUsecase(
      transactionRepository,
      accountRepository,
      batch
    );

    // Regressão: recurrence.endDate undefined fazia o writeBatch do
    // Firestore rejeitar a escrita ("Unsupported field value:
    // undefined (found in field recurrence.endDate...)").
    const created = await usecase.execute("user-1", {
      type: TransactionTypes.WITHDRAW,
      kind: TransactionKind.SIMPLE,
      description: "Mercado",
      amount: 150,
      categoryId: "cat-1",
      accountId: account.id,
      dueDate: due(2026, 1),
      recurrence: {},
    });

    const saved = await transactionRepository.findById(created.id);
    expect(saved).not.toBeNull();
    expect(() =>
      assertNoUndefinedDeep(transactionRepository.serialize(created))
    ).not.toThrow();
    expect(
      (transactionRepository.serialize(created) as { recurrence: object })
        .recurrence
    ).not.toHaveProperty("endDate");
  });
});
