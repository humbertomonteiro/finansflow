import { CategoryRepositoryFirestore } from "@/infra/repositories/FirebaseCategoryRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { GoalRepositoryFirestore } from "@/infra/repositories/FirebaseGoalRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { RemoveCategoryUsecase } from "@/domain/usecases/category/RemoveCategoryUsecase";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

export const removeCategoryController = async (
  categoryId: string,
  userId?: string
): Promise<string> => {
  const usecase = new RemoveCategoryUsecase(
    new CategoryRepositoryFirestore(),
    new UserRepositoryFirestore(),
    new TransactionRepositoryFirestore(),
    new GoalRepositoryFirestore(),
    new FirestoreBatchWriter()
  );
  return usecase.execute(categoryId, userId ?? requireAuthUid());
};
