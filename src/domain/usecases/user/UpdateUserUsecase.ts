import { IRepository } from "../../interfaces/repository/repository";
import { User } from "../../entities/user/User";

/**
 * Atualiza o perfil do próprio usuário. Só o nome é editável por
 * aqui: e-mail é a credencial do Firebase Auth (troca de e-mail é
 * fluxo próprio do Auth) e os arrays de vínculos são mantidos pelos
 * usecases de conta/categoria — nunca pelo chamador.
 */
export class UpdateUserUsecase {
  constructor(private readonly userRepository: IRepository<User>) {}

  async execute(userId: string, userData: { name?: string }): Promise<User> {
    const existingUser = await this.userRepository.findById(userId);

    if (!existingUser) {
      throw new Error("User not found");
    }

    const newUser = existingUser.update({ name: userData.name });

    const updatedUser = await this.userRepository.update(userId, newUser);

    return updatedUser;
  }
}
