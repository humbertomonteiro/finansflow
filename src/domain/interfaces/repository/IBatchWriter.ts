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

export interface IBatchWriter {
  commit(writes: StagedWrite[]): Promise<void>;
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
