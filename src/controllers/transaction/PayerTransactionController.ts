import { PayerTransactionUseCase } from "@/domain/usecases/transaction/PayerTransactionUsecase";
import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const payerTransactionController = async (
  transactionId: string,
  year: number,
  month: number,
  paidAccountId?: string,
  targetPaid?: boolean
) => {
  const useCase = new PayerTransactionUseCase(
    new TransactionRepositoryFirestore(),
    new AccountRepositoryFirestore(),
    new FirestoreBatchWriter(),
    new UserRepositoryFirestore(),
    new CreditCardRepositoryFirestore()
  );
  return useCase.execute(
    requireAuthUid(),
    transactionId,
    year,
    month,
    paidAccountId,
    targetPaid
  );
};
