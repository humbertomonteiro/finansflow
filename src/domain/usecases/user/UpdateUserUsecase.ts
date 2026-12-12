import { IRepository } from "../../interfaces/repository/repository";
import { User } from "../../entities/user/User";

export class UpdateUserUsecase {
  constructor(private readonly userRepository: IRepository<User>) {}

  async execute(userId: string, userData: Partial<User>): Promise<User> {
    const existingUser = await this.userRepository.findById(userId);

    if (!existingUser) {
      throw new Error("User not found");
    }

    // Antes, o parâmetro era sombreado pelo usuário buscado e o update
    // aplicava os dados antigos sobre si mesmos (nenhuma alteração).
    const newUser = existingUser.update({
      name: userData.name,
      email: userData.email,
      accountsIds: userData.accountsIds,
      categoriesIds: userData.categoriesIds,
    });

    const updatedUser = await this.userRepository.update(userId, newUser);

    return updatedUser;
  }
}
