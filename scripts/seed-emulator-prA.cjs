// Semeia o emulador via REST (Auth signUp + Firestore REST com
// Bearer owner, aceito pelo emulador como admin) para screenshots e
// verificação de teclado do PR A (Etapa 3). Uso:
//   node scripts/seed-emulator-prA.cjs
const PROJECT = "demo-finansflow";
const AUTH = "http://127.0.0.1:9099";
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;

const ts = (y, m, d) => ({
  timestampValue: new Date(Date.UTC(y, m - 1, d, 12)).toISOString(),
});
const str = (v) => ({ stringValue: v });
const num = (v) => ({ doubleValue: v });
const bool = (v) => ({ booleanValue: v });
const map = (fields) => ({ mapValue: { fields } });
const arr = (values) => ({ arrayValue: { values } });

async function put(path, fields) {
  const res = await fetch(`${FS}/${path}`, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
}

async function authPost(endpoint, body) {
  const res = await fetch(
    `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=demo`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data));
  return data;
}

async function main() {
  let authData;
  try {
    authData = await authPost("signUp", {
      email: "demo@finansflow.dev",
      password: "demo1234",
      displayName: "Usuária Demo",
      returnSecureToken: true,
    });
  } catch {
    authData = await authPost("signInWithPassword", {
      email: "demo@finansflow.dev",
      password: "demo1234",
      returnSecureToken: true,
    });
  }
  const uid = authData.localId;
  console.log("uid:", uid);

  await put(`users/${uid}`, {
    id: str(uid),
    name: str("Usuária Demo"),
    email: str("demo@finansflow.dev"),
  });

  const defaults = [
    ["cat-salario", "Salário"],
    ["cat-moradia", "Moradia"],
    ["cat-mercado", "Mercado"],
    ["cat-transporte", "Transporte"],
    ["cat-lazer", "Lazer"],
  ];
  for (const [id, name] of defaults) {
    await put(`categorys/${id}`, { id: str(id), name: str(name), default: bool(true) });
  }
  await put("categorys/cat-viagens", {
    id: str("cat-viagens"),
    name: str("Viagens"),
    userId: str(uid),
  });

  await put("accounts/acc-principal", {
    id: str("acc-principal"),
    userId: str(uid),
    name: str("Conta Principal"),
    balance: num(4520.75),
    updatedAt: ts(2026, 12, 12),
  });
  await put("accounts/acc-poupanca", {
    id: str("acc-poupanca"),
    userId: str(uid),
    name: str("Poupança"),
    balance: num(12000),
    updatedAt: ts(2026, 12, 12),
  });

  await put("credit_cards/cc-demo", {
    id: str("cc-demo"),
    userId: str(uid),
    name: str("Cartão Demo"),
    creditLimit: num(5000),
    closingDay: num(15),
    dueDay: num(25),
    color: str("#7c3aed"),
    updatedAt: ts(2026, 12, 12),
  });

  const ph = (y, m, d, amount, isPaid) =>
    map({
      dueDate: ts(y, m, d),
      amount: num(amount),
      isPaid: bool(isPaid),
      paidAt: isPaid ? ts(y, m, d) : { nullValue: null },
      ...(isPaid ? { paidAccountId: str("acc-principal") } : {}),
    });

  const tx = (id, fields) =>
    put(`transactions/${id}`, { id: str(id), userId: str(uid), recurrence: map({}), ...fields });

  await tx("tx-salario", {
    type: str("deposit"), kind: str("simple"), description: str("Salário"),
    amount: num(6500), dueDate: ts(2026, 12, 5),
    categoryId: str("cat-salario"), accountId: str("acc-principal"),
    paymentHistory: arr([ph(2026, 12, 5, 6500, true)]),
  });
  await tx("tx-aluguel", {
    type: str("withdraw"), kind: str("fixed"), description: str("Aluguel"),
    amount: num(1800), dueDate: ts(2026, 11, 20),
    categoryId: str("cat-moradia"), accountId: str("acc-principal"),
    paymentHistory: arr([ph(2026, 11, 20, 1800, true)]),
  });
  // Parcelada de conta em 4/5 na ocorrência de dezembro/2026
  await tx("tx-celular", {
    type: str("withdraw"), kind: str("installment"), description: str("Celular"),
    amount: num(2500), dueDate: ts(2026, 9, 10),
    categoryId: str("cat-lazer"), accountId: str("acc-principal"),
    recurrence: map({ installmentsCount: num(5) }),
    paymentHistory: arr([
      ph(2026, 9, 10, 500, true),
      ph(2026, 10, 10, 500, true),
      ph(2026, 11, 10, 500, true),
      ph(2026, 12, 10, 500, false),
      ph(2027, 1, 10, 500, false),
    ]),
  });
  await tx("tx-mercado", {
    type: str("withdraw"), kind: str("simple"), description: str("Mercado"),
    amount: num(642.37), dueDate: ts(2026, 12, 10),
    categoryId: str("cat-mercado"), accountId: str("acc-principal"),
    paymentHistory: arr([ph(2026, 12, 10, 642.37, true)]),
  });
  await tx("tx-cartao-1", {
    type: str("withdraw"), kind: str("simple"), description: str("Livros"),
    amount: num(189.9), dueDate: ts(2026, 12, 8),
    categoryId: str("cat-lazer"), creditCardId: str("cc-demo"),
    paymentHistory: arr([ph(2026, 12, 8, 189.9, false)]),
  });
  await tx("tx-cartao-parcelado", {
    type: str("withdraw"), kind: str("installment"), description: str("Notebook"),
    amount: num(2700), dueDate: ts(2026, 12, 2),
    categoryId: str("cat-lazer"), creditCardId: str("cc-demo"),
    recurrence: map({ installmentsCount: num(3) }),
    paymentHistory: arr([
      ph(2026, 12, 2, 900, false),
      ph(2027, 1, 2, 900, false),
      ph(2027, 2, 2, 900, false),
    ]),
  });

  // Transferência entre contas (verificação das duas colunas Origem | Destino)
  await tx("tx-transferencia", {
    type: str("transfer"), kind: str("simple"), description: str("Reserva do mês"),
    amount: num(800), dueDate: ts(2026, 12, 6),
    categoryId: str(""), accountId: str("acc-principal"), targetAccountId: str("acc-poupanca"),
    paymentHistory: arr([ph(2026, 12, 6, 800, true)]),
  });

  await put("goals/goal-mercado", {
    id: str("goal-mercado"),
    userId: str(uid),
    categoryId: str("cat-mercado"),
    monthlyLimit: num(1200),
  });

  // Valores longos para a verificação do resumo de Metas no mobile:
  // orçamento total R$ 12.345,67 × gasto R$ 9.876,54
  // (Mercado 642,37 + Moradia 1.800,00 + Reforma 7.434,17).
  await tx("tx-reforma", {
    type: str("withdraw"), kind: str("simple"), description: str("Reforma"),
    amount: num(7434.17), dueDate: ts(2026, 12, 5),
    categoryId: str("cat-moradia"), accountId: str("acc-principal"),
    paymentHistory: arr([ph(2026, 12, 5, 7434.17, true)]),
  });
  await put("goals/goal-moradia", {
    id: str("goal-moradia"),
    userId: str(uid),
    categoryId: str("cat-moradia"),
    monthlyLimit: num(11145.67),
  });

  console.log("seed ok");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
