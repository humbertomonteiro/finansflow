import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import {
  EditTransactionUseCase,
  EditScope,
  EditPayload,
  planTransactionEdit,
  editAccountDeltas,
} from "@/domain/usecases/transaction/EditTransactionUseCase";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const editTransactionController = async (
  transactionId: string,
  payload: EditPayload,
  scope: EditScope,
  year?: number,
  month?: number
) => {
  const useCase = new EditTransactionUseCase(
    new TransactionRepositoryFirestore(),
    new AccountRepositoryFirestore(),
    new FirestoreBatchWriter(),
    new UserRepositoryFirestore(),
    new CreditCardRepositoryFirestore()
  );
  return useCase.execute(requireAuthUid(), transactionId, payload, scope, year, month);
};

export { EditScope, planTransactionEdit, editAccountDeltas };
export type { EditPayload };
