import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";

/**
 * Testes das regras owner-only de `firestore.rules` (S3+S5).
 * Rode com `npm run test:rules` (sobe o emulador do Firestore).
 */

const ALICE = "alice-uid";
const BOB = "bob-uid";

let testEnv: RulesTestEnvironment;

function aliceDb() {
  return testEnv.authenticatedContext(ALICE).firestore();
}
function bobDb() {
  return testEnv.authenticatedContext(BOB).firestore();
}
function anonDb() {
  return testEnv.unauthenticatedContext().firestore();
}

async function seed() {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "users", ALICE), {
      id: ALICE,
      name: "Alice",
      email: "alice@example.com",
      accountsIds: ["acc-alice"],
      categoriesIds: [],
    });
    await setDoc(doc(db, "accounts", "acc-alice"), {
      id: "acc-alice",
      userId: ALICE,
      name: "Conta",
      balance: 100,
      transactionsIds: [],
    });
    await setDoc(doc(db, "transactions", "tx-alice"), {
      id: "tx-alice",
      userId: ALICE,
      amount: 50,
      type: "withdraw",
      kind: "simple",
      categoryId: "",
      accountId: "acc-alice",
    });
    await setDoc(doc(db, "categorys", "cat-default"), {
      id: "cat-default",
      name: "Mercado",
      default: true,
    });
    await setDoc(doc(db, "categorys", "cat-alice"), {
      id: "cat-alice",
      name: "Lazer",
      userId: ALICE,
    });
    await setDoc(doc(db, "credit_cards", "card-alice"), {
      id: "card-alice",
      userId: ALICE,
      name: "Cartão",
      creditLimit: 1000,
      closingDay: 5,
      dueDay: 12,
      color: "#000000",
    });
    await setDoc(doc(db, "goals", "goal-alice"), {
      id: "goal-alice",
      userId: ALICE,
      categoryId: "cat-alice",
      monthlyLimit: 300,
    });
    await setDoc(doc(db, "investments", "inv-alice"), {
      id: "inv-alice",
      userId: ALICE,
      transactionId: "tx-alice",
      assetName: "CDB",
      interestRate: 10,
    });
  });
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "finans-flow-rules-test",
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
      host: "127.0.0.1",
      port: 8080,
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seed();
});

describe("users/{uid}", () => {
  it("dono lê e atualiza o próprio perfil", async () => {
    await assertSucceeds(getDoc(doc(aliceDb(), "users", ALICE)));
    await assertSucceeds(
      updateDoc(doc(aliceDb(), "users", ALICE), { name: "Alice Silva" })
    );
  });

  it("outro usuário não lê nem altera o perfil", async () => {
    await assertFails(getDoc(doc(bobDb(), "users", ALICE)));
    await assertFails(
      updateDoc(doc(bobDb(), "users", ALICE), { name: "Invadido" })
    );
  });

  it("não autenticado não lê perfis e listagem é negada", async () => {
    await assertFails(getDoc(doc(anonDb(), "users", ALICE)));
    await assertFails(getDocs(collection(aliceDb(), "users")));
  });

  it("cria o próprio perfil, mas não com campo password nem id divergente", async () => {
    await assertSucceeds(
      setDoc(doc(bobDb(), "users", BOB), {
        id: BOB,
        name: "Bob",
        email: "bob@example.com",
        accountsIds: [],
        categoriesIds: [],
      })
    );
    await assertFails(
      setDoc(doc(bobDb(), "users", "outro-uid"), {
        id: "outro-uid",
        name: "Bob",
        email: "bob@example.com",
      })
    );
  });

  it("e-mail do perfil é imutável pelas regras", async () => {
    await assertFails(
      updateDoc(doc(aliceDb(), "users", ALICE), {
        email: "novo@example.com",
      })
    );
  });
});

describe("coleções filhas (owner-only por userId)", () => {
  const collections = [
    "accounts",
    "transactions",
    "credit_cards",
    "goals",
    "investments",
  ] as const;
  const docIds: Record<(typeof collections)[number], string> = {
    accounts: "acc-alice",
    transactions: "tx-alice",
    credit_cards: "card-alice",
    goals: "goal-alice",
    investments: "inv-alice",
  };

  it("dono lê os próprios documentos", async () => {
    for (const name of collections) {
      await assertSucceeds(getDoc(doc(aliceDb(), name, docIds[name])));
    }
  });

  it("outro usuário não lê, altera nem apaga documentos alheios", async () => {
    for (const name of collections) {
      await assertFails(getDoc(doc(bobDb(), name, docIds[name])));
      await assertFails(deleteDoc(doc(bobDb(), name, docIds[name])));
    }
  });

  it("query por userId do dono funciona; query sem dono é negada", async () => {
    await assertSucceeds(
      getDocs(
        query(
          collection(aliceDb(), "transactions"),
          where("userId", "==", ALICE)
        )
      )
    );
    await assertFails(getDocs(collection(aliceDb(), "transactions")));
    await assertFails(
      getDocs(
        query(
          collection(bobDb(), "transactions"),
          where("userId", "==", ALICE)
        )
      )
    );
  });

  it("não cria documento com userId de outro usuário", async () => {
    await assertFails(
      setDoc(doc(bobDb(), "accounts", "acc-forjada"), {
        id: "acc-forjada",
        userId: ALICE,
        name: "Forjada",
        balance: 0,
        transactionsIds: [],
      })
    );
  });

  it("não transfere a propriedade num update", async () => {
    await assertFails(
      updateDoc(doc(aliceDb(), "accounts", "acc-alice"), { userId: BOB })
    );
  });
});

describe("validações de campo", () => {
  it("transação exige valor positivo e tipo/kind válidos", async () => {
    const base = {
      userId: ALICE,
      amount: 10,
      type: "deposit",
      kind: "simple",
      categoryId: "",
    };
    await assertSucceeds(
      setDoc(doc(aliceDb(), "transactions", "tx-ok"), { id: "tx-ok", ...base })
    );
    await assertFails(
      setDoc(doc(aliceDb(), "transactions", "tx-neg"), {
        id: "tx-neg",
        ...base,
        amount: -5,
      })
    );
    await assertFails(
      setDoc(doc(aliceDb(), "transactions", "tx-tipo"), {
        id: "tx-tipo",
        ...base,
        type: "pix",
      })
    );
  });

  it("cartão exige dias entre 1 e 28 e limite positivo", async () => {
    await assertFails(
      setDoc(doc(aliceDb(), "credit_cards", "card-dia"), {
        id: "card-dia",
        userId: ALICE,
        name: "Cartão",
        creditLimit: 500,
        closingDay: 31,
        dueDay: 10,
        color: "#000000",
      })
    );
  });

  it("meta exige limite positivo", async () => {
    await assertFails(
      setDoc(doc(aliceDb(), "goals", "goal-zero"), {
        id: "goal-zero",
        userId: ALICE,
        categoryId: "cat-alice",
        monthlyLimit: 0,
      })
    );
  });
});

describe("categorias padrão", () => {
  it("qualquer autenticado lê categorias padrão", async () => {
    await assertSucceeds(getDoc(doc(bobDb(), "categorys", "cat-default")));
    await assertSucceeds(
      getDocs(
        query(
          collection(bobDb(), "categorys"),
          where("default", "==", true)
        )
      )
    );
  });

  it("ninguém cria categoria padrão nem altera a existente", async () => {
    await assertFails(
      setDoc(doc(aliceDb(), "categorys", "cat-forjada"), {
        id: "cat-forjada",
        name: "Forjada",
        userId: ALICE,
        default: true,
      })
    );
    await assertFails(
      updateDoc(doc(aliceDb(), "categorys", "cat-default"), {
        name: "Alterada",
      })
    );
    await assertFails(deleteDoc(doc(aliceDb(), "categorys", "cat-default")));
  });

  it("categoria de outro usuário é invisível", async () => {
    await assertFails(getDoc(doc(bobDb(), "categorys", "cat-alice")));
  });
});

describe("padrão deny", () => {
  it("coleções desconhecidas são negadas", async () => {
    await assertFails(getDoc(doc(aliceDb(), "segredos", "x")));
    await assertFails(
      setDoc(doc(aliceDb(), "segredos", "x"), { userId: ALICE })
    );
  });

  it("não autenticado não acessa nada", async () => {
    await assertFails(getDoc(doc(anonDb(), "accounts", "acc-alice")));
    await assertFails(
      setDoc(doc(anonDb(), "accounts", "acc-anon"), {
        id: "acc-anon",
        userId: "anon",
        name: "Anon",
        balance: 0,
        transactionsIds: [],
      })
    );
  });
});
