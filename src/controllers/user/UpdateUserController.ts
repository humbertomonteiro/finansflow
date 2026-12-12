import { User } from "@/domain/entities/user/User";
import { UpdateUserUsecase } from "@/domain/usecases/user/UpdateUserUsecase";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";

export const UpdateUserController = async (
  userId: string,
  user: Partial<User>
) => {
  const updateUser = new UpdateUserUsecase(new UserRepositoryFirestore());
  return updateUser.execute(userId, { name: user.name });
};
