import {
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
}
