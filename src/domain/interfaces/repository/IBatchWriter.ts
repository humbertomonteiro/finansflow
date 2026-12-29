import { IRepository } from "./repository";

/**
 * Escrita atômica multi-documento (auditoria B6).
 *
 * Usecases compõem a lista de escritas finais (saldo + transação,
 * usuário + conta, cascatas) e fazem um único `commit`: ou tudo é
 * gravado, ou nada é. No Firestore isso é um `writeBatch`; nos testes,
 * o `InMemoryBatchWriter` aplica tudo-ou-nada sobre os repositórios
 * fake e permite injetar falha de commit.
 */
export interface StagedWrite {
  collection: string;
  id: string;
  /** Documento serializado; ausente quando `delete` é true. */
  data?: unknown;
  delete?: boolean;
}

/**
 * Escopo de uma transação de leitura+escrita: tudo que é lido aqui
 * é relido na tentativa que commita (Firestore `runTransaction`
 * repete o callback sob contenção). É o que torna pagar/desmarcar
 * idempotente mesmo com toggles concorrentes: a decisão usa o
 * estado vigente no commit, nunca uma leitura velha.
 */
export interface AtomicScope {
  get(collection: string, id: string): Promise<unknown | null>;
  set(collection: string, id: string, data: unknown): void;
  delete(collection: string, id: string): void;
}

export interface IBatchWriter {
  commit(writes: StagedWrite[]): Promise<void>;
  /**
   * Transação atômica com leitura (opcional: implementada pelo
   * Firestore e pelo fake em memória). Sem ela, os usecases caem
   * no commit em batch com os valores lidos antes.
   */
  runAtomic?<T>(work: (scope: AtomicScope) => Promise<T>): Promise<T>;
}

/** Prepara a escrita (criação/substituição) de uma entidade. */
export function stageSave<T extends { id: string }>(
  repository: IRepository<T>,
  entity: T
): StagedWrite {
  return {
    collection: repository.collectionName,
    id: entity.id,
    data: repository.serialize(entity),
  };
}

/** Prepara a exclusão de um documento. */
export function stageDelete<T>(
  repository: IRepository<T>,
  id: string
): StagedWrite {
  return { collection: repository.collectionName, id, delete: true };
}
