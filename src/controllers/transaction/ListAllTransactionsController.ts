import { TransactionsListByUserUsecase } from "@/domain/usecases/transaction/TransactionsListByUserUsecase";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

/**
 * Lista as transações do dono numa query escopada por userId, com
 * merge legado pelos vínculos (contas/cartões) até a migração.
 * Erros propagam para o contexto exibir estado de erro com retry.
 */
export const ListAllTransactionsController = async (
  legacyAccountIds: string[] = [],
  legacyCreditCardIds: string[] = []
): Promise<ITransaction[]> => {
  const usecase = new TransactionsListByUserUsecase(
    new TransactionRepositoryFirestore()
  );
  return usecase.execute(requireAuthUid(), legacyAccountIds, legacyCreditCardIds);
};
