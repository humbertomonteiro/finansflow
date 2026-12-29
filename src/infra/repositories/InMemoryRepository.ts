import { IRepository } from "../../domain/interfaces/repository/repository";
import { stripUndefinedDeep } from "@/utils/firestoreData";

/**
 * Repositório em memória para testes dos usecases, sem Firebase.
 *
 * Clona os dados na escrita e na leitura (structuredClone) para imitar a
 * fronteira de persistência do Firestore: mutações feitas no objeto após o
 * `save` não vazam para o "banco" sem um `update` explícito.
 *
 * Os campos `failNext*` permitem injetar falhas nos testes para verificar
 * que operações compostas não deixam estado parcial para trás. Para
 * escritas atômicas multi-documento, use o `InMemoryBatchWriter`, que
 * opera sobre `snapshotData`/`applySet`/`applyDelete`/`restoreData`.
 */
export class InMemoryRepository<T extends { id: string }>
  implements IRepository<T>
{
  readonly collectionName: string;

  private data = new Map<string, T>();

  failNextSave = false;
  failNextUpdate = false;
  failNextDelete = false;

  constructor(collectionName = "memory") {
    this.collectionName = collectionName;
  }

  serialize(entity: T): unknown {
    // Espelha os repositórios Firestore: serializa via toJSON e remove
    // `undefined` em profundidade, para os testes exercitarem o mesmo
    // formato que vai para o banco.
    const candidate = entity as unknown as { toJSON?: unknown };
    const raw =
      entity && typeof candidate.toJSON === "function"
        ? (candidate.toJSON as () => unknown)()
        : entity;
    return stripUndefinedDeep(structuredClone(raw));
  }

  deserialize(data: unknown): T {
    return structuredClone(data) as T;
  }

  async save(data: T): Promise<T> {
    if (this.failNextSave) {
      this.failNextSave = false;
      throw new Error("InMemoryRepository: injected save failure");
    }
    this.data.set(data.id, structuredClone(data));
    return structuredClone(data);
  }

  async findAll(): Promise<T[]> {
    return [...this.data.values()].map((item) => structuredClone(item));
  }

  async findById(id: string): Promise<T | null> {
    const item = this.data.get(id);
    return item ? structuredClone(item) : null;
  }

  async findByUserId(userId: string): Promise<T[]> {
    return [...this.data.values()]
      .filter((item) => (item as { userId?: string }).userId === userId)
      .map((item) => structuredClone(item));
  }

  async getTransactionsForAccount(accountId: string): Promise<T[]> {
    return [...this.data.values()]
      .filter(
        (item) => (item as { accountId?: string }).accountId === accountId
      )
      .map((item) => structuredClone(item));
  }

  async getTransactionsByCreditCard(creditCardId: string): Promise<T[]> {
    return [...this.data.values()]
      .filter(
        (item) =>
          (item as { creditCardId?: string }).creditCardId === creditCardId
      )
      .map((item) => structuredClone(item));
  }

  async update(id: string, data: T): Promise<T> {
    if (this.failNextUpdate) {
      this.failNextUpdate = false;
      throw new Error("InMemoryRepository: injected update failure");
    }
    if (!this.data.has(id)) {
      throw new Error("Item not found");
    }
    this.data.set(id, structuredClone(data));
    return structuredClone(data);
  }

  async delete(id: string): Promise<void> {
    if (this.failNextDelete) {
      this.failNextDelete = false;
      throw new Error("InMemoryRepository: injected delete failure");
    }
    if (!this.data.has(id)) {
      throw new Error("Item not found");
    }
    this.data.delete(id);
  }

  async findByEmail(email: string): Promise<T | null> {
    const item = [...this.data.values()].find(
      (entry) => (entry as { email?: string }).email === email
    );
    return item ? structuredClone(item) : null;
  }

  /** Suporte ao InMemoryBatchWriter (commit tudo-ou-nada). */
  snapshotData(): Map<string, T> {
    return new Map(
      [...this.data.entries()].map(([id, item]) => [id, structuredClone(item)])
    );
  }

  restoreData(snapshot: Map<string, T>): void {
    this.data = new Map(
      [...snapshot.entries()].map(([id, item]) => [id, structuredClone(item)])
    );
  }

  applySet(id: string, data: T): void {
    this.data.set(id, structuredClone(data));
  }

  applyDelete(id: string): void {
    this.data.delete(id);
  }
}
