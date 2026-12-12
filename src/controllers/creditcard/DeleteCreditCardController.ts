import { DeleteCreditCardUsecase } from "@/domain/usecases/creditcard/DeleteCreditCardUsecase";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const DeleteCreditCardController = async (
  cardId: string,
  userId?: string
): Promise<void> => {
  if (!cardId) throw new Error("cardId é obrigatório");
  const usecase = new DeleteCreditCardUsecase(
    new CreditCardRepositoryFirestore(),
    new TransactionRepositoryFirestore()
  );
  return usecase.execute(userId ?? requireAuthUid(), cardId);
};
