import { IRepository } from "../../domain/interfaces/repository/repository";

/**
 * Repositório em memória para testes dos usecases, sem Firebase.
 *
 * Clona os dados na escrita e na leitura (structuredClone) para imitar a
 * fronteira de persistência do Firestore: mutações feitas no objeto após o
 * `save` não vazam para o "banco" sem um `update` explícito.
 *
 * Os campos `failNext*` permitem injetar falhas nos testes para verificar
 * que operações compostas não deixam estado parcial para trás.
 */
export class InMemoryRepository<T extends { id: string }>
  implements IRepository<T>
{
  private readonly data = new Map<string, T>();

  failNextSave = false;
  failNextUpdate = false;
  failNextDelete = false;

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
}
