import { IAccount } from "@/domain/interfaces/account/IAccount";
import { Account } from "@/domain/entities/account/Account";
import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { CreateAccountUsecase } from "@/domain/usecases/account/CreateAccountUsecase";

export const createAccountController = async (
  userId: string,
  accountData: Pick<IAccount, "name" | "balance">
): Promise<Account> => {
  const usecase = new CreateAccountUsecase(
    new AccountRepositoryFirestore(),
    new UserRepositoryFirestore(),
    new FirestoreBatchWriter(),
    new TransactionRepositoryFirestore()
  );
  return usecase.execute(userId, accountData);
};
