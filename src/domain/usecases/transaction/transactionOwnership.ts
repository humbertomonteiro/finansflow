import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { IRepository } from "@/domain/interfaces/repository/repository";
import { Account } from "@/domain/entities/account/Account";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { User } from "@/domain/entities/user/User";
import { OwnershipError } from "../shared/ownership";

/**
 * Propriedade de uma transação (S3): `tx.userId === uid`. Para
 * documentos legados sem `userId`, o dono é resolvido pelo vínculo
 * (conta em `users.accountsIds`/`account.userId`, ou
 * `creditCard.userId`) — caminho que deixa de ser exercido depois
 * da migração para UID.
 */
export async function assertTransactionOwnership(
  tx: ITransaction,
  userId: string,
  repositories?: {
    accountRepository?: IRepository<Account>;
    creditCardRepository?: IRepository<CreditCard>;
    userRepository?: IRepository<User>;
  }
): Promise<void> {
  if (!userId) throw new OwnershipError("Usuário não autenticado.");
  if (tx.userId !== undefined) {
    if (tx.userId !== userId) {
      throw new OwnershipError("Transação pertence a outro usuário.");
    }
    return;
  }

  // Legado sem userId: resolve pelo vínculo.
  if (tx.creditCardId && repositories?.creditCardRepository) {
    const card = await repositories.creditCardRepository.findById(
      tx.creditCardId
    );
    if (card && card.userId === userId) return;
  }
  if (tx.accountId && repositories?.accountRepository) {
    const account = await repositories.accountRepository.findById(
      tx.accountId
    );
    if (account) {
      if (account.userId === userId) return;
      if (account.userId === undefined && repositories.userRepository) {
        const user = await repositories.userRepository.findById(userId);
        if (user?.accountsIds.includes(tx.accountId)) return;
      }
    }
  }
  throw new OwnershipError("Transação pertence a outro usuário.");
}

/** Confere que a conta existe e pertence ao usuário (legado tolerado). */
export async function loadOwnedAccount(
  accountRepository: IRepository<Account>,
  accountId: string,
  userId: string,
  userRepository?: IRepository<User>
): Promise<Account> {
  const accountData = await accountRepository.findById(accountId);
  if (!accountData) throw new Error("Conta não encontrada");
  const account = Account.fromData(accountData);
  if (account.userId !== undefined) {
    if (account.userId !== userId) {
      throw new OwnershipError("Conta pertence a outro usuário.");
    }
    return account;
  }
  if (userRepository) {
    const user = await userRepository.findById(userId);
    if (user?.accountsIds.includes(accountId)) {
      // Devolve a conta já com o dono preenchido: a escrita seguinte
      // precisa carregar `userId`, senão as regras owner-only negam
      // o lote inteiro.
      return Account.fromData({ ...accountData, userId });
    }
  }
  throw new OwnershipError("Conta pertence a outro usuário.");
}
