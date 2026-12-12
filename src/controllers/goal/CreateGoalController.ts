import { Goal } from "@/domain/entities/goal/Goal";
import { CreateGoalUsecase } from "@/domain/usecases/goal/CreateGoalUsecase";
import { GoalRepositoryFirestore } from "@/infra/repositories/FirebaseGoalRepository";
import { CategoryRepositoryFirestore } from "@/infra/repositories/FirebaseCategoryRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";

export const CreateGoalController = async (
  userId: string,
  categoryId: string,
  monthlyLimit: number
): Promise<Goal> => {
  if (!userId) throw new Error("userId é obrigatório");
  if (!categoryId) throw new Error("categoryId é obrigatório");
  if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0)
    throw new Error("Limite mensal deve ser maior que zero");

  const usecase = new CreateGoalUsecase(
    new GoalRepositoryFirestore(),
    new CategoryRepositoryFirestore(),
    new UserRepositoryFirestore()
  );
  return usecase.execute(userId, categoryId, monthlyLimit);
};
