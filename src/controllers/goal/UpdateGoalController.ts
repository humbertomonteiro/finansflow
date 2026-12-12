import { Goal } from "@/domain/entities/goal/Goal";
import { UpdateGoalUsecase } from "@/domain/usecases/goal/UpdateGoalUsecase";
import { GoalRepositoryFirestore } from "@/infra/repositories/FirebaseGoalRepository";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const UpdateGoalController = async (
  goalId: string,
  monthlyLimit: number,
  userId?: string
): Promise<Goal> => {
  if (!goalId) throw new Error("goalId é obrigatório");
  if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0)
    throw new Error("Limite mensal deve ser maior que zero");

  const usecase = new UpdateGoalUsecase(new GoalRepositoryFirestore());
  return usecase.execute(userId ?? requireAuthUid(), goalId, monthlyLimit);
};
