import { IRepository } from "../../interfaces/repository/repository";
import {
  IBatchWriter,
  stageSave,
} from "../../interfaces/repository/IBatchWriter";
import { User } from "../../entities/user/User";
import { Account } from "../../entities/account/Account";

/**
 * Cadastro atômico do perfil + conta inicial (B6): os dois documentos
 * nascem no mesmo commit — ou o usuário existe com a conta inicial,
 * ou nada é gravado (o controller então remove a credencial do Auth).
 */
export class RegisterUserUseCase {
  constructor(
    private readonly userRepository: IRepository<User>,
    private readonly accountRepository: IRepository<Account>,
    private readonly batch: IBatchWriter
  ) {}

  async execute(props: {
    uid: string;
    name: string;
    email: string;
  }): Promise<User> {
    const account = Account.create({
      userId: props.uid,
      name: "Conta",
      balance: 0,
      transactionsIds: [],
      updatedAt: new Date(),
    });

    const user = User.create({
      id: props.uid,
      name: props.name,
      email: props.email,
      accountsIds: [account.id],
      categoriesIds: [],
    });

    await this.batch.commit([
      stageSave(this.userRepository, user),
      stageSave(this.accountRepository, account),
    ]);

    return user;
  }
}
