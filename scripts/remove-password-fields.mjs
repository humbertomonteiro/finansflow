/**
 * Remove o campo `password` (hash bcrypt legado) dos documentos da
 * coleção `users` no Firestore.
 *
 * Contexto: versões antigas do Finans Flow gravavam um hash bcrypt da
 * senha no Firestore. O código atual não grava nem lê esse campo (a
 * credencial vive só no Firebase Auth), mas os hashes já gravados
 * continuam no banco até esta limpeza ser executada.
 *
 * Uso (a partir da raiz do repositório):
 *
 *   npm install --no-save firebase-admin
 *   GOOGLE_APPLICATION_CREDENTIALS=/caminho/para/service-account.json \
 *     node scripts/remove-password-fields.mjs           # dry-run (padrão)
 *   GOOGLE_APPLICATION_CREDENTIALS=/caminho/para/service-account.json \
 *     node scripts/remove-password-fields.mjs --apply   # aplica a limpeza
 *
 * A credencial é lida apenas da variável de ambiente
 * GOOGLE_APPLICATION_CREDENTIALS (arquivo de conta de serviço do seu
 * projeto Firebase). Nunca commite esse arquivo.
 */

import { readFile } from "node:fs/promises";

const APPLY = process.argv.includes("--apply");
const COLLECTION = "users";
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

async function main() {
  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!credentialsPath) {
    console.error(
      "Defina GOOGLE_APPLICATION_CREDENTIALS com o caminho do arquivo de conta de serviço."
    );
    process.exit(1);
  }

  const admin = await loadAdmin();
  const serviceAccount = JSON.parse(await readFile(credentialsPath, "utf8"));

  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });

  const db = admin.firestore();
  const snapshot = await db.collection(COLLECTION).get();

  const affected = snapshot.docs.filter(
    (doc) => "password" in doc.data()
  );

  console.log(
    `${snapshot.size} documento(s) em "${COLLECTION}"; ${affected.length} com o campo "password".`
  );

  if (affected.length === 0) {
    console.log("Nada a fazer.");
    return;
  }

  if (!APPLY) {
    console.log(
      "Dry-run: nenhum documento foi alterado. Rode com --apply para remover o campo."
    );
    return;
  }

  for (let i = 0; i < affected.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const doc of affected.slice(i, i + BATCH_LIMIT)) {
      batch.update(doc.ref, {
        password: admin.firestore.FieldValue.delete(),
      });
    }
    await batch.commit();
    console.log(
      `Lote aplicado: ${Math.min(i + BATCH_LIMIT, affected.length)}/${affected.length}`
    );
  }

  console.log("Limpeza concluída: campo \"password\" removido.");
}

main().catch((error) => {
  console.error("Falha na limpeza:", error);
  process.exit(1);
});
