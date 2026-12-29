import {
  AtomicScope,
  IBatchWriter,
  StagedWrite,
} from "@/domain/interfaces/repository/IBatchWriter";
import { InMemoryRepository } from "./InMemoryRepository";
import { assertNoUndefinedDeep } from "@/utils/firestoreData";

/**
 * Batch tudo-ou-nada sobre repositórios em memória, para testes.
 *
 * `failNextCommit` injeta a falha do commit inteiro (como uma falha
 * de rede no `writeBatch.commit()`): nenhuma escrita é aplicada, o
 * que permite provar que os usecases não deixam estado parcial.
 */
export class InMemoryBatchWriter implements IBatchWriter {
  failNextCommit = false;

  /** Serializa transações atômicas, como o Firestore faz sob contenção. */
  private atomicQueue: Promise<unknown> = Promise.resolve();

  private readonly repositories = new Map<
    string,
    InMemoryRepository<{ id: string }>
  >();

  constructor(repositories: InMemoryRepository<{ id: string }>[]) {
    for (const repository of repositories) {
      this.repositories.set(repository.collectionName, repository);
    }
  }

  async commit(writes: StagedWrite[]): Promise<void> {
    if (this.failNextCommit) {
      this.failNextCommit = false;
      throw new Error("InMemoryBatchWriter: injected commit failure");
    }

    const snapshots = new Map<string, Map<string, { id: string }>>();
    for (const [name, repository] of this.repositories) {
      snapshots.set(name, repository.snapshotData());
    }

    try {
      // Reproduz a rejeição do Firestore a `undefined` (inclusive
      // aninhado) para os testes pegarem regressões de serialização.
      for (const write of writes) {
        if (!write.delete) assertNoUndefinedDeep(write.data);
      }

      for (const write of writes) {
        const repository = this.repositories.get(write.collection);
        if (!repository) {
          throw new Error(
            `InMemoryBatchWriter: coleção não registrada "${write.collection}"`
          );
        }
        if (write.delete) {
          repository.applyDelete(write.id);
        } else {
          repository.applySet(write.id, write.data as { id: string });
        }
      }
    } catch (error) {
      for (const [name, repository] of this.repositories) {
        repository.restoreData(snapshots.get(name)!);
      }
      throw error;
    }
  }

  /**
   * Espelha o `runTransaction` do Firestore: executa um callback por
   * vez (fila), lê o estado vigente e, se o callback lançar,
   * restaura tudo — nenhum toggle concorrente lê saldo velho.
   */
  async runAtomic<T>(work: (scope: AtomicScope) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      if (this.failNextCommit) {
        this.failNextCommit = false;
        throw new Error("InMemoryBatchWriter: injected commit failure");
      }
      const snapshots = new Map<string, Map<string, { id: string }>>();
      for (const [name, repository] of this.repositories) {
        snapshots.set(name, repository.snapshotData());
      }
      const repo = (collection: string) => {
        const repository = this.repositories.get(collection);
        if (!repository) {
          throw new Error(
            `InMemoryBatchWriter: coleção não registrada "${collection}"`
          );
        }
        return repository;
      };
      const scope: AtomicScope = {
        get: async (collection, id) => {
          const data = repo(collection).snapshotData().get(id);
          return data ? structuredClone(data) : null;
        },
        set: (collection, id, data) => {
          assertNoUndefinedDeep(data);
          repo(collection).applySet(id, data as { id: string });
        },
        delete: (collection, id) => {
          repo(collection).applyDelete(id);
        },
      };
      try {
        return await work(scope);
      } catch (error) {
        for (const [name, repository] of this.repositories) {
          repository.restoreData(snapshots.get(name)!);
        }
        throw error;
      }
    };
    const result = this.atomicQueue.then(run, run);
    this.atomicQueue = result.catch(() => undefined);
    return result;
  }
}
