import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { SettleInstallmentsUseCase } from "@/domain/usecases/transaction/SettleInstallmentsUseCase";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const settleInstallmentsController = async (
  transactionId: string,
  settlementAmount: number,
  payingAccountId: string
) => {
  const useCase = new SettleInstallmentsUseCase(
    new TransactionRepositoryFirestore(),
    new AccountRepositoryFirestore(),
    new FirestoreBatchWriter(),
    new UserRepositoryFirestore(),
    new CreditCardRepositoryFirestore()
  );
  return useCase.execute(
    requireAuthUid(),
    transactionId,
    settlementAmount,
    payingAccountId
  );
};
