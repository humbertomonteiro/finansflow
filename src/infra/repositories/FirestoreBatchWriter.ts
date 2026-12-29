import {
  doc,
  runTransaction,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import {
  AtomicScope,
  IBatchWriter,
  StagedWrite,
} from "@/domain/interfaces/repository/IBatchWriter";
import { db } from "../services/firebaseConfig";
import { stripUndefinedDeep } from "@/utils/firestoreData";

/** Limite de operações por writeBatch do Firestore. */
const BATCH_LIMIT = 500;

/**
 * Commit atômico via `writeBatch` do Firestore (B6). Conjuntos com
 * mais de 500 escritas (cascatas grandes) são divididos em lotes
 * sequenciais — cada lote é atômico; os fluxos comuns (pagar,
 * transferir, quitar, registrar) cabem em um único lote.
 */
export class FirestoreBatchWriter implements IBatchWriter {
  async commit(writes: StagedWrite[]): Promise<void> {
    for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
      const batch = writeBatch(db);
      for (const write of writes.slice(i, i + BATCH_LIMIT)) {
        const ref = doc(db, write.collection, write.id);
        if (write.delete) {
          batch.delete(ref);
        } else {
          // Firestore rejeita `undefined` em qualquer profundidade
          // (ex.: recurrence.endDate) — remove antes de gravar.
          batch.set(ref, stripUndefinedDeep(write.data) as DocumentData);
        }
      }
      await batch.commit();
    }
  }

  /**
   * Transação de leitura+escrita (`runTransaction`): sob contenção
   * o Firestore repete o callback com leituras frescas, então dois
   * toggles concorrentes na mesma conta não se sobrescrevem — o
   * segundo decide sobre o saldo/estado que o primeiro gravou.
   * Leituras precisam vir antes das escritas no callback (regra do
   * Firestore); quem usa o escopo já organiza assim.
   */
  async runAtomic<T>(work: (scope: AtomicScope) => Promise<T>): Promise<T> {
    return runTransaction(db, async (transaction) => {
      const scope: AtomicScope = {
        get: async (collection, id) => {
          const snap = await transaction.get(doc(db, collection, id));
          return snap.exists() ? snap.data() : null;
        },
        set: (collection, id, data) => {
          transaction.set(
            doc(db, collection, id),
            stripUndefinedDeep(data) as DocumentData
          );
        },
        delete: (collection, id) => {
          transaction.delete(doc(db, collection, id));
        },
      };
      return work(scope);
    });
  }
}
