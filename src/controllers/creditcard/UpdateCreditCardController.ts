import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { UpdateCreditCardUsecase } from "@/domain/usecases/creditcard/UpdateCreditCardUsecase";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const UpdateCreditCardController = async (
  cardId: string,
  props: Partial<Omit<ICreditCard, "id" | "userId">>,
  userId?: string
): Promise<CreditCard> => {
  if (!cardId) throw new Error("cardId é obrigatório");
  const usecase = new UpdateCreditCardUsecase(
    new CreditCardRepositoryFirestore()
  );
  return usecase.execute(userId ?? requireAuthUid(), cardId, props);
};
