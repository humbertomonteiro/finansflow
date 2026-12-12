import { DeleteGoalUsecase } from "@/domain/usecases/goal/DeleteGoalUsecase";
import { GoalRepositoryFirestore } from "@/infra/repositories/FirebaseGoalRepository";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const DeleteGoalController = async (
  goalId: string,
  userId?: string
): Promise<void> => {
  if (!goalId) throw new Error("goalId é obrigatório");
  const usecase = new DeleteGoalUsecase(new GoalRepositoryFirestore());
  return usecase.execute(userId ?? requireAuthUid(), goalId);
};
