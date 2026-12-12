import { DeleteInvestmentUsecase } from "@/domain/usecases/investment/DeleteInvestmentUsecase";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const DeleteInvestmentController = async (
  investmentId: string,
  userId?: string
): Promise<void> => {
  if (!investmentId) throw new Error("investmentId é obrigatório");
  const usecase = new DeleteInvestmentUsecase(
    new InvestmentRepositoryFirestore()
  );
  return usecase.execute(userId ?? requireAuthUid(), investmentId);
};
