export interface IRepository<T> {
  /** Nome da coleção Firestore (ou chave lógica no repositório fake). */
  readonly collectionName: string;
  save(data: T): Promise<T>;
  findAll(): Promise<T[]>;
  findById(id: string): Promise<T | null>;
  update(id: string, data: T): Promise<T>;
  delete(id: string): Promise<void>;
  /**
   * Serializa a entidade para o formato gravado (conversões de
   * Timestamp etc.). Usado pelas escritas atômicas em batch, que
   * precisam do documento final sem executar a escrita.
   */
  serialize(entity: T): unknown;
  /** Inverso de `serialize`, para reler documentos dentro de uma transação atômica. */
  deserialize?(data: unknown): T;
  findByUserId?(userId: string): Promise<T[]>;
  getTransactionsForAccount?(accountId: string): Promise<T[]>;
  getTransactionsByCreditCard?(creditCardId: string): Promise<T[]>;
}
