import { Investment } from "@/domain/entities/investment/Investment";
import { UpdateInvestmentUsecase } from "@/domain/usecases/investment/UpdateInvestmentUsecase";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const UpdateInvestmentController = async (
  investmentId: string,
  props: { assetName?: string; interestRate?: number },
  userId?: string
): Promise<Investment> => {
  if (!investmentId) throw new Error("investmentId é obrigatório");
  const usecase = new UpdateInvestmentUsecase(
    new InvestmentRepositoryFirestore()
  );
  return usecase.execute(userId ?? requireAuthUid(), investmentId, props);
};
