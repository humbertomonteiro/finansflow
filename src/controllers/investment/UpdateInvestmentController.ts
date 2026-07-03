import { Investment } from "@/domain/entities/investment/Investment";
import { UpdateInvestmentUsecase } from "@/domain/usecases/investment/UpdateInvestmentUsecase";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";

export const UpdateInvestmentController = async (
  investmentId: string,
  props: { assetName?: string; interestRate?: number }
): Promise<Investment> => {
  if (!investmentId) throw new Error("investmentId é obrigatório");
  const repo = new InvestmentRepositoryFirestore();
  const usecase = new UpdateInvestmentUsecase(repo);
  return await usecase.execute(investmentId, props);
};
