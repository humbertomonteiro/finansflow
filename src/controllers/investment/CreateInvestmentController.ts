import { Investment } from "@/domain/entities/investment/Investment";
import { CreateInvestmentUsecase } from "@/domain/usecases/investment/CreateInvestmentUsecase";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";

export const CreateInvestmentController = async (
  userId: string,
  transactionId: string,
  assetName: string,
  interestRate: number
): Promise<Investment> => {
  if (!userId) throw new Error("userId é obrigatório");
  if (!transactionId) throw new Error("transactionId é obrigatório");
  const usecase = new CreateInvestmentUsecase(
    new InvestmentRepositoryFirestore(),
    new TransactionRepositoryFirestore()
  );
  return usecase.execute(userId, transactionId, assetName, interestRate);
};
