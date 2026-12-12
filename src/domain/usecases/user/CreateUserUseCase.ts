import { IRepository } from "../../interfaces/repository/repository";
import { IUser } from "../../interfaces/user/IUser";
import { User } from "../../entities/user/User";

export class CreateUserUseCase {
  constructor(private readonly userRepository: IRepository<IUser>) {}

  /**
   * Cria o perfil do usuário em `users/{uid}` (S3+S5).
   *
   * O `id` recebido é o UID do Firebase Auth — nunca um id gerado
   * localmente. A unicidade do e-mail é garantida pelo Firebase Auth
   * (`auth/email-already-in-use`) antes desta etapa.
   */
  async execute(user: IUser): Promise<User> {
    const newUser = User.create({ ...user });

    await this.userRepository.save(newUser);

    return newUser;
  }
}
