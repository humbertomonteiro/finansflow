import { RestoreTransactionUsecase } from "@/domain/usecases/transaction/RestoreTransactionUsecase";
import {
  BalanceUpdate,
  TransactionUndoSnapshot
} from "@/domain/usecases/transaction/RemoveTransactionUsecase";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const RestoreTransactionController = async (
  snapshot: TransactionUndoSnapshot
): Promise<BalanceUpdate> => {
  const usecase = new RestoreTransactionUsecase(
    new TransactionRepositoryFirestore(),
    new AccountRepositoryFirestore(),
    new FirestoreBatchWriter(),
    new UserRepositoryFirestore(),
    new CreditCardRepositoryFirestore(),
    new InvestmentRepositoryFirestore()
  );
  return usecase.execute(requireAuthUid(), snapshot);
};
