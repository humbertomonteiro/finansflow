import { describe, expect, it } from "vitest";
import { Account } from "@/domain/entities/account/Account";
import { Category } from "@/domain/entities/category/Category";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { Goal } from "@/domain/entities/goal/Goal";
import { Investment } from "@/domain/entities/investment/Investment";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { User } from "@/domain/entities/user/User";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { InMemoryBatchWriter } from "@/infra/repositories/InMemoryBatchWriter";
import { InMemoryRepository } from "@/infra/repositories/InMemoryRepository";
import { ResetUserDataUsecase } from "../ResetUserDataUsecase";
import { BalanceDiagnosticUsecase } from "@/domain/usecases/account/BalanceDiagnosticUsecase";

const USER = "user-1";
const OTHER = "user-2";

function makeWorld() {
  const userRepo = new InMemoryRepository<User>("users");
  const accRepo = new InMemoryRepository<Account>("accounts");
  const txRepo = new InMemoryRepository<Transaction>("transactions");
  const catRepo = new InMemoryRepository<Category>("categorys");
  const cardRepo = new InMemoryRepository<CreditCard>("credit_cards");
  const goalRepo = new InMemoryRepository<Goal>("goals");
  const invRepo = new InMemoryRepository<Investment>("investments");
  const batch = new InMemoryBatchWriter(
    [userRepo, accRepo, txRepo, catRepo, cardRepo, goalRepo, invRepo].map(
      (r) => r as InMemoryRepository<{ id: string }>
    )
  );
  const usecase = new ResetUserDataUsecase(
    userRepo,
    accRepo,
    txRepo,
    catRepo,
    cardRepo,
    goalRepo,
    invRepo,
    batch
  );
  return { userRepo, accRepo, txRepo, catRepo, cardRepo, goalRepo, invRepo, batch, usecase };
}

async function seedUser(
  w: ReturnType<typeof makeWorld>,
  userId: string,
  name: string
) {
  const account = Account.create({
    userId,
    name: "Conta principal",
    balance: 1234,
    transactionsIds: [],
    updatedAt: new Date(),
  });
  await w.accRepo.save(account);
  const category = Category.create({ userId, name: "Mercado" });
  await w.catRepo.save(category);
  await w.userRepo.save(
    User.create({
      id: userId,
      name,
      email: `${userId}@example.com`,
      accountsIds: [account.id],
      categoriesIds: [category.id],
    })
  );
  const tx = Transaction.create({
    userId,
    type: TransactionTypes.DEPOSIT,
    kind: TransactionKind.FIXED,
    description: "Salário fixo",
    amount: 5000,
    categoryId: category.id,
    accountId: account.id,
    dueDate: new Date(Date.UTC(2026, 0, 15)),
    recurrence: {},
  });
  await w.txRepo.save(tx);
  await w.cardRepo.save(
    CreditCard.create({
      userId,
      name: "Cartão roxo",
      creditLimit: 3000,
      closingDay: 15,
      dueDay: 25,
      color: "#7c3aed",
      updatedAt: new Date(),
    })
  );
  await w.goalRepo.save(
    Goal.create({ userId, categoryId: category.id, monthlyLimit: 800 })
  );
  await w.invRepo.save(
    Investment.create({
      userId,
      transactionId: tx.id,
      assetName: "Tesouro Selic",
      interestRate: 0.01,
    })
  );
  return { account, category, tx };
}

describe("começar do zero: apaga só os dados do usuário", () => {
  it("inventário conta todas as coleções financeiras", async () => {
    const w = makeWorld();
    await seedUser(w, USER, "Usuario Um");
    await seedUser(w, OTHER, "Usuario Dois");

    const inventory = await w.usecase.inventory(USER);
    expect(inventory).toEqual({
      transactions: 1,
      investments: 1,
      goals: 1,
      creditCards: 1,
      categories: 1,
      accounts: 1,
      total: 6,
    });
  });

  it("apaga tudo, preserva perfil/outro usuário/padrão e recria Conta zerada", async () => {
    const w = makeWorld();
    await seedUser(w, USER, "Usuario Um");
    const other = await seedUser(w, OTHER, "Usuario Dois");
    // Categoria padrão do sistema: sem dono, nunca apagada.
    await w.catRepo.save(
      Category.fromData({ id: "padrao-1", name: "Alimentação", default: true })
    );

    const progress: Array<[number, number]> = [];
    const counts = await w.usecase.execute(USER, (p) =>
      progress.push([p.deleted, p.total])
    );
    expect(counts.total).toBe(6);
    expect(progress[progress.length - 1]).toEqual([6, 6]);

    // Nada do usuário restou nas coleções financeiras.
    expect(await w.txRepo.findByUserId(USER)).toHaveLength(0);
    expect(await w.cardRepo.findByUserId(USER)).toHaveLength(0);
    expect(await w.goalRepo.findByUserId(USER)).toHaveLength(0);
    expect(await w.invRepo.findByUserId(USER)).toHaveLength(0);
    expect(await w.catRepo.findByUserId(USER)).toHaveLength(0);

    // Onboarding restaurado: uma conta "Conta", saldo 0 derivado.
    const accounts = await w.accRepo.findByUserId(USER);
    expect(accounts).toHaveLength(1);
    expect(accounts[0].name).toBe("Conta");
    expect(accounts[0].balance).toBe(0);
    const [diagnostic] = new BalanceDiagnosticUsecase().execute(
      accounts,
      await w.txRepo.findAll()
    );
    expect(diagnostic.calculatedBalance).toBe(0);
    expect(diagnostic.difference).toBe(0);

    // Perfil preservado, apontando só para a conta nova.
    const profile = await w.userRepo.findById(USER);
    expect(profile?.name).toBe("Usuario Um");
    expect(profile?.email).toBe(`${USER}@example.com`);
    expect(profile?.accountsIds).toEqual([accounts[0].id]);
    expect(profile?.categoriesIds).toEqual([]);

    // Outro usuário e categoria padrão intactos.
    expect(await w.txRepo.findByUserId(OTHER)).toHaveLength(1);
    expect((await w.accRepo.findById(other.account.id))?.balance).toBe(1234);
    expect(await w.catRepo.findById("padrao-1")).not.toBeNull();
  });

  it("backup exporta tudo em JSON antes de apagar", async () => {
    const w = makeWorld();
    await seedUser(w, USER, "Usuario Um");

    const backup = await w.usecase.exportBackup(USER);
    expect(backup.counts.total).toBe(6);
    expect(backup.data.transactions).toHaveLength(1);
    expect(backup.data.accounts).toHaveLength(1);
    // JSON de verdade: sem Date/Timestamp vazando.
    const json = JSON.stringify(backup);
    const parsed = JSON.parse(json);
    expect(parsed.data.transactions[0].description).toBe("Salário fixo");
    expect(typeof parsed.data.transactions[0].dueDate).toBe("string");
  });

  it("falha no meio é retomável: rodar de novo termina sem duplicar conta", async () => {
    const w = makeWorld();
    await seedUser(w, USER, "Usuario Um");

    // Primeira tentativa morre no primeiro lote de exclusão.
    w.batch.failNextCommit = true;
    await expect(w.usecase.execute(USER)).rejects.toThrow();

    // Retomada apaga o restante e recria UMA conta inicial.
    await w.usecase.execute(USER);
    expect(await w.txRepo.findByUserId(USER)).toHaveLength(0);
    expect(await w.accRepo.findByUserId(USER)).toHaveLength(1);

    // Rodar de novo (idempotente) continua com uma conta só.
    await w.usecase.execute(USER);
    const accounts = await w.accRepo.findByUserId(USER);
    expect(accounts).toHaveLength(1);
    expect(accounts[0].balance).toBe(0);
  });

  it("lotes grandes: mais de 400 documentos apagam com progresso", async () => {
    const w = makeWorld();
    const { account, category } = await seedUser(w, USER, "Usuario Um");
    for (let i = 0; i < 450; i++) {
      await w.txRepo.save(
        Transaction.create({
          userId: USER,
          type: TransactionTypes.WITHDRAW,
          kind: TransactionKind.SIMPLE,
          description: `gasto ${i}`,
          amount: 10,
          categoryId: category.id,
          accountId: account.id,
          dueDate: new Date(Date.UTC(2026, 0, 10)),
          recurrence: {},
        })
      );
    }

    const progress: number[] = [];
    const counts = await w.usecase.execute(USER, (p) =>
      progress.push(p.deleted)
    );
    expect(counts.transactions).toBe(451);
    expect(progress).toEqual([0, 400, counts.total]);
    expect(await w.txRepo.findByUserId(USER)).toHaveLength(0);
  });
});
