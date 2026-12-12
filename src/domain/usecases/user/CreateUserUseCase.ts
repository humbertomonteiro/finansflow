import { IRepository } from "../../interfaces/repository/repository";
import { IUser } from "../../interfaces/user/IUser";
import { User } from "../../entities/user/User";

export class CreateUserUseCase {
  constructor(private readonly userRepository: IRepository<IUser>) {}

  /**
   * Cria o perfil do usuário no Firestore.
   *
   * A unicidade do e-mail é garantida pelo Firebase Auth
   * (`auth/email-already-in-use`) antes desta etapa — não varremos mais a
   * coleção `users` inteira para checar duplicidade (auditoria S2).
   */
  async execute(user: Omit<IUser, "id">): Promise<User> {
    const newUser = User.create({ ...user });

    await this.userRepository.save(newUser);

    return newUser;
  }
}
