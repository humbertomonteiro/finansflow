import { IRepository } from "../../interfaces/repository/repository";
import { Account } from "../../entities/account/Account";
import { User } from "../../entities/user/User";

export class RemoveAccountUsecase {
  constructor(
    private readonly accountRepository: IRepository<Account>,
    private readonly userRepository: IRepository<User>
  ) {}

  /**
   * Remove a conta e o vínculo no documento do dono.
   *
   * Quando `userId` é informado, o dono é localizado direto por ID — sem
   * varrer a coleção `users` inteira (auditoria S2). A varredura continua
   * apenas como fallback para chamadas legadas sem `userId`.
   */
  async execute(accountId: string, userId?: string): Promise<string> {
    const account = await this.accountRepository.findById(accountId);
    if (!account) throw new Error("Account not found");

    const user = userId
      ? await this.userRepository.findById(userId)
      : (await this.userRepository.findAll()).find((u) =>
          u.accountsIds.includes(accountId)
        );

    if (user && user.accountsIds.includes(accountId)) {
      const updatedUser = user.removeAccount(accountId);
      await this.userRepository.update(user.id, updatedUser);
    }

    await this.accountRepository.delete(accountId);

    return `Account ${accountId} removed successfully`;
  }
}
