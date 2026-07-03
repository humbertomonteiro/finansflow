import { Investment } from "@/domain/entities/investment/Investment";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";

export const ListInvestmentsByUserController = async (
  userId: string
): Promise<Investment[]> => {
  if (!userId) throw new Error("userId é obrigatório");
  const repo = new InvestmentRepositoryFirestore();
  return await repo.findByUserId(userId);
};
