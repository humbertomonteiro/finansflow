import { Investment } from "@/domain/entities/investment/Investment";
import { CreateInvestmentUsecase } from "@/domain/usecases/investment/CreateInvestmentUsecase";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";

export const CreateInvestmentController = async (
  userId: string,
  transactionId: string,
  assetName: string,
  interestRate: number
): Promise<Investment> => {
  if (!userId) throw new Error("userId é obrigatório");
  if (!transactionId) throw new Error("transactionId é obrigatório");
  const repo = new InvestmentRepositoryFirestore();
  const usecase = new CreateInvestmentUsecase(repo);
  return await usecase.execute(userId, transactionId, assetName, interestRate);
};
