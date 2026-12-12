import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { RemoveAccountUsecase } from "@/domain/usecases/account/RemoveAccountUsecase";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const removeAccountController = async (
  accountId: string,
  userId?: string
): Promise<string> => {
  const usecase = new RemoveAccountUsecase(
    new AccountRepositoryFirestore(),
    new UserRepositoryFirestore(),
    new TransactionRepositoryFirestore(),
    new FirestoreBatchWriter()
  );
  return usecase.execute(accountId, userId ?? requireAuthUid());
};
