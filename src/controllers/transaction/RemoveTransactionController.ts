import { RemoveTransactionUsecase } from "@/domain/usecases/transaction/RemoveTransactionUsecase";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { TransactionRemovalScope } from "@/domain/enums/transaction/TransactionRemovalScope";
import { BalanceUpdate } from "@/domain/usecases/transaction/RemoveTransactionUsecase";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const RemoveTransactionController = async (
  transactionId: string,
  scope: TransactionRemovalScope = TransactionRemovalScope.ALL,
  year?: number,
  month?: number
): Promise<BalanceUpdate> => {
  const usecase = new RemoveTransactionUsecase(
    new TransactionRepositoryFirestore(),
    new AccountRepositoryFirestore(),
    new FirestoreBatchWriter(),
    new UserRepositoryFirestore(),
    new CreditCardRepositoryFirestore(),
    new InvestmentRepositoryFirestore()
  );
  return usecase.execute(requireAuthUid(), transactionId, scope, year, month);
};
