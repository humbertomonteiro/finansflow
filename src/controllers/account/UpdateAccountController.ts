import { IAccount } from "@/domain/interfaces/account/IAccount";
import { Account } from "@/domain/entities/account/Account";
import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { UpdateAccountUsecase } from "@/domain/usecases/account/UpdateAccountUsecase";

/**
 * Atualiza nome e/ou saldo de uma conta. Mudança de saldo gera a
 * transação de ajuste no mesmo commit (B17).
 */
export const updateAccountController = async (
  accountId: string,
  userId: string,
  props: Pick<Partial<IAccount>, "name" | "balance">
): Promise<Account> => {
  if (!accountId) throw new Error("accountId é obrigatório");
  if (!userId) throw new Error("userId é obrigatório");
  if (props.balance !== undefined && !Number.isFinite(props.balance)) {
    throw new Error("Saldo inválido");
  }
  if (props.name !== undefined && props.name.trim().length < 3) {
    throw new Error("Nome deve ter ao menos 3 caracteres");
  }

  const usecase = new UpdateAccountUsecase(
    new AccountRepositoryFirestore(),
    new UserRepositoryFirestore(),
    new FirestoreBatchWriter(),
    new TransactionRepositoryFirestore()
  );
  return usecase.execute(accountId, userId, props);
};
