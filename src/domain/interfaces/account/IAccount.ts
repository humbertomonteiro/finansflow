export interface IAccount {
  id: string;
  /**
   * UID do dono (Firebase Auth). Opcional no tipo apenas para tolerar
   * documentos legados anteriores à migração para UID; toda conta nova
   * é criada com `userId` e as regras do Firestore exigem o campo.
   */
  userId?: string;
  name: string;
  balance: number;
  updatedAt: Date;
  transactionsIds: string[];
}
