import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { CreateCreditCardUsecase } from "@/domain/usecases/creditcard/CreateCreditCardUsecase";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";

export const CreateCreditCardController = async (
  userId: string,
  props: {
    name: string;
    creditLimit: number;
    closingDay: number;
    dueDay: number;
    color: string;
  }
): Promise<CreditCard> => {
  if (!userId) throw new Error("userId é obrigatório");
  const usecase = new CreateCreditCardUsecase(
    new CreditCardRepositoryFirestore(),
    new UserRepositoryFirestore()
  );
  return usecase.execute(userId, { ...props, updatedAt: new Date() });
};
