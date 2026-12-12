import { Category } from "@/domain/entities/category/Category";
import { CreateCategoryUsecase } from "@/domain/usecases/category/CreateCategoryUsecase";
import { CategoryRepositoryFirestore } from "@/infra/repositories/FirebaseCategoryRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";

export const CreateCategoryController = async (
  userId: string,
  categoryData: { name: string; description?: string }
): Promise<Category> => {
  if (!userId) throw new Error("userId é obrigatório");
  if (!categoryData.name?.trim()) throw new Error("Nome é obrigatório");

  const usecase = new CreateCategoryUsecase(
    new CategoryRepositoryFirestore(),
    new UserRepositoryFirestore(),
    new FirestoreBatchWriter()
  );
  return usecase.execute(userId, categoryData);
};
