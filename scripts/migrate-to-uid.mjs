/**
 * Migração para UID como chave de propriedade (auditoria S3+S5).
 *
 * Estado legado: o perfil vive em `users/{idAleatório}`, ligado ao
 * Firebase Auth apenas pelo e-mail; contas e transações não têm
 * `userId`. Estado alvo: perfil em `users/{uid}` e `userId == uid`
 * em todas as coleções filhas — pré-requisito para publicar as
 * regras owner-only de `firestore.rules`.
 *
 * O que o script faz, para cada usuário do Firebase Auth:
 *   1. localiza o perfil legado pelo e-mail;
 *   2. cria `users/{uid}` copiando nome/e-mail/vínculos, SEM o campo
 *      legado `password`;
 *   3. atualiza `userId` antigo → uid em categorys, credit_cards,
 *      goals e investments;
 *   4. preenche `userId` em accounts (via `accountsIds` do perfil) e
 *      em transactions (via conta ou cartão do dono);
 *   5. só no `--apply`, e após confirmar a cópia, remove o documento
 *      legado de `users`.
 *
 * Casos não resolvidos (Auth sem perfil, perfil sem Auth, e-mail
 * duplicado) são apenas relatados — nada é apagado nesses casos.
 * O script é idempotente: rodar de novo não duplica nem quebra.
 *
 * Uso (a partir da raiz do repositório):
 *
 *   npm install --no-save firebase-admin
 *   GOOGLE_APPLICATION_CREDENTIALS=/caminho/service-account.json \
 *     node scripts/migrate-to-uid.mjs            # dry-run (padrão)
 *   GOOGLE_APPLICATION_CREDENTIALS=/caminho/service-account.json \
 *     node scripts/migrate-to-uid.mjs --apply    # aplica a migração
 *
 * Faça backup/export do Firestore antes do `--apply`. A credencial é
 * lida apenas da variável de ambiente; nunca commite esse arquivo.
 */

const APPLY = process.argv.includes("--apply");
const BATCH_LIMIT = 400;

async function loadAdmin() {
  try {
    const admin = await import("firebase-admin");
    return admin.default ?? admin;
  } catch {
    console.error(
      "firebase-admin não encontrado. Rode antes: npm install --no-save firebase-admin"
    );
    process.exit(1);
  }
}

const admin = await loadAdmin();
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error(
    "Defina GOOGLE_APPLICATION_CREDENTIALS com o caminho da conta de serviço."
  );
  process.exit(1);
}
admin.initializeApp({ credential: admin.credential.applicationDefault() });
const db = admin.firestore();
const auth = admin.auth();

const report = {
  mode: APPLY ? "apply" : "dry-run",
  authUsers: 0,
  alreadyMigrated: 0,
  profilesCreated: 0,
  legacyProfilesRemoved: 0,
  updated: { categorys: 0, credit_cards: 0, goals: 0, investments: 0, accounts: 0, transactions: 0 },
  unresolved: [],
};

let batch = db.batch();
let batchOps = 0;
async function flushBatch(force = false) {
  if (batchOps === 0) return;
  if (force || batchOps >= BATCH_LIMIT) {
    if (APPLY) await batch.commit();
    batch = db.batch();
    batchOps = 0;
  }
}
function stageSet(ref, data, merge = false) {
  batch.set(ref, data, { merge });
  batchOps += 1;
}
function stageUpdate(ref, data) {
  batch.update(ref, data);
  batchOps += 1;
}
function stageDelete(ref) {
  batch.delete(ref);
  batchOps += 1;
}

async function listAllAuthUsers() {
  const users = [];
  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    users.push(...page.users);
    pageToken = page.pageToken;
  } while (pageToken);
  return users;
}

async function updateUserIdWhere(collection, field, value, uid, counterKey) {
  const snap = await db.collection(collection).where(field, "==", value).get();
  for (const doc of snap.docs) {
    if (doc.data().userId !== uid) {
      stageUpdate(doc.ref, { userId: uid });
      report.updated[counterKey] += 1;
      await flushBatch();
    }
  }
  return snap.docs.map((d) => d.id);
}

const authUsers = await listAllAuthUsers();
report.authUsers = authUsers.length;
const authEmails = new Set(authUsers.map((u) => (u.email || "").toLowerCase()));

for (const authUser of authUsers) {
  const uid = authUser.uid;
  const email = authUser.email;
  if (!email) {
    report.unresolved.push({ uid, reason: "usuário do Auth sem e-mail" });
    continue;
  }

  const targetRef = db.collection("users").doc(uid);
  const targetSnap = await targetRef.get();

  const legacySnap = await db
    .collection("users")
    .where("email", "==", email)
    .get();
  const legacyDocs = legacySnap.docs.filter((d) => d.id !== uid);

  if (legacyDocs.length > 1) {
    report.unresolved.push({
      uid,
      email,
      reason: `e-mail duplicado em users (${legacyDocs.length} documentos legados)`,
    });
    continue;
  }

  if (!targetSnap.exists() && legacyDocs.length === 0) {
    report.unresolved.push({ uid, email, reason: "Auth sem perfil no Firestore" });
    continue;
  }

  const legacy = legacyDocs[0];
  const profileData = targetSnap.exists()
    ? targetSnap.data()
    : legacy.data();
  const oldId = legacy?.id;
  const accountsIds = profileData.accountsIds || [];

  if (!targetSnap.exists()) {
    const rest = { ...profileData };
    delete rest.password;
    stageSet(targetRef, {
      ...rest,
      id: uid,
      email,
      accountsIds,
      categoriesIds: profileData.categoriesIds || [],
    });
    report.profilesCreated += 1;
    await flushBatch(true);
  } else {
    report.alreadyMigrated += 1;
  }

  // Filhos que já carregavam userId (id legado do perfil).
  let cardIds = [];
  if (oldId) {
    await updateUserIdWhere("categorys", "userId", oldId, uid, "categorys");
    cardIds = await updateUserIdWhere("credit_cards", "userId", oldId, uid, "credit_cards");
    await updateUserIdWhere("goals", "userId", oldId, uid, "goals");
    await updateUserIdWhere("investments", "userId", oldId, uid, "investments");
  }
  if (cardIds.length === 0) {
    const cardsSnap = await db
      .collection("credit_cards")
      .where("userId", "==", uid)
      .get();
    cardIds = cardsSnap.docs.map((d) => d.id);
  }

  // Contas: dono via accountsIds do perfil.
  for (const accountId of accountsIds) {
    const accountRef = db.collection("accounts").doc(accountId);
    const accountSnap = await accountRef.get();
    if (!accountSnap.exists()) {
      report.unresolved.push({
        uid,
        email,
        reason: `conta ${accountId} citada no perfil não existe`,
      });
      continue;
    }
    if (accountSnap.data().userId !== uid) {
      stageUpdate(accountRef, { userId: uid });
      report.updated.accounts += 1;
      await flushBatch();
    }
  }

  // Transações: dono via conta ou cartão.
  for (const accountId of accountsIds) {
    await updateUserIdWhere("transactions", "accountId", accountId, uid, "transactions");
  }
  for (const cardId of cardIds) {
    await updateUserIdWhere("transactions", "creditCardId", cardId, uid, "transactions");
  }
  if (oldId) {
    await updateUserIdWhere("transactions", "userId", oldId, uid, "transactions");
  }

  // Remove o perfil legado só com a cópia confirmada.
  if (legacy) {
    if (APPLY) {
      await flushBatch(true);
      const confirm = await targetRef.get();
      if (confirm.exists()) {
        stageDelete(legacy.ref);
        report.legacyProfilesRemoved += 1;
        await flushBatch(true);
      } else {
        report.unresolved.push({
          uid,
          email,
          reason: "cópia users/{uid} não confirmada; perfil legado mantido",
        });
      }
    } else {
      report.legacyProfilesRemoved += 1; // seria removido no apply
    }
  }
}

// Perfis sem usuário correspondente no Auth: apenas relata.
const allProfiles = await db.collection("users").get();
for (const doc of allProfiles.docs) {
  const email = (doc.data().email || "").toLowerCase();
  const isUidDoc = authUsers.some((u) => u.uid === doc.id);
  if (!isUidDoc && !authEmails.has(email)) {
    report.unresolved.push({
      profileId: doc.id,
      email: doc.data().email,
      reason: "perfil sem usuário no Firebase Auth",
    });
  }
}

await flushBatch(true);

console.log(JSON.stringify(report, null, 2));
console.log(
  APPLY
    ? "\nMigração aplicada. Próximos passos: deploy do código, publicar firestore.rules/índices e smoke test."
    : "\nDry-run: nada foi gravado. Confira o relatório e rode com --apply para migrar."
);
