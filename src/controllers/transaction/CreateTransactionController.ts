import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { CategoryRepositoryFirestore } from "@/infra/repositories/FirebaseCategoryRepository";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { CreateTransactionUsecase } from "@/domain/usecases/transaction/CreateTransactionUsecase";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const createTransactionController = async (
  transaction: Omit<ITransaction, "id" | "paymentHistory" | "userId">
) => {
  const usecase = new CreateTransactionUsecase(
    new TransactionRepositoryFirestore(),
    new AccountRepositoryFirestore(),
    new FirestoreBatchWriter(),
    new CategoryRepositoryFirestore(),
    new CreditCardRepositoryFirestore(),
    new UserRepositoryFirestore()
  );
  return usecase.execute(requireAuthUid(), transaction);
};
