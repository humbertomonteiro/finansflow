import { IRepository } from "../../interfaces/repository/repository";
import { Account } from "../../entities/account/Account";
import { User } from "../../entities/user/User";

/**
 * Lista as contas do dono por `userId` (query escopada), mesclando
 * contas legadas ainda ligadas só por `users.accountsIds` e sem
 * `userId` gravado (compatibilidade até a migração rodar).
 */
export class ListAccountByUserUsecase {
  constructor(
    private readonly accountRepository: IRepository<Account>,
    private readonly userRepository: IRepository<User>
  ) {}

  async execute(userId: string): Promise<Account[]> {
    const user = await this.userRepository.findById(userId);
    if (!user) throw new Error("User not found");

    const byOwner = this.accountRepository.findByUserId
      ? await this.accountRepository.findByUserId(userId)
      : [];
    const byId = new Map(byOwner.map((account) => [account.id, account]));

    const legacyIds = user.accountsIds.filter((id) => !byId.has(id));
    if (legacyIds.length > 0) {
      const legacy = await Promise.all(
        legacyIds.map((accountId) =>
          this.accountRepository.findById(accountId)
        )
      );
      for (const account of legacy) {
        // Legada válida: sem userId (pré-migração) ou já do próprio dono.
        if (account && (account.userId === undefined || account.userId === userId)) {
          byId.set(account.id, account);
        }
      }
    }

    return [...byId.values()];
  }
}
