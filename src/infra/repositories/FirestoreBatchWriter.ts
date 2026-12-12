import { doc, writeBatch, type DocumentData } from "firebase/firestore";
import {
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
}
