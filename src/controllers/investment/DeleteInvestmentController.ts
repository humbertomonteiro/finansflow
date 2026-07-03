import { DeleteInvestmentUsecase } from "@/domain/usecases/investment/DeleteInvestmentUsecase";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";

export const DeleteInvestmentController = async (
  investmentId: string
): Promise<void> => {
  if (!investmentId) throw new Error("investmentId é obrigatório");
  const repo = new InvestmentRepositoryFirestore();
  const usecase = new DeleteInvestmentUsecase(repo);
  return await usecase.execute(investmentId);
};
