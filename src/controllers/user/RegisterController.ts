import { CreateUserUseCase } from "@/domain/usecases/user/CreateUserUseCase";
import { CreateAccountUsecase } from "@/domain/usecases/account/CreateAccountUsecase";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { AddAccountUsecase } from "@/domain/usecases/account/AddAccountUsecase";
import { auth } from "@/infra/services/firebaseConfig";
import { createUserWithEmailAndPassword, deleteUser } from "firebase/auth";
import { mapAuthError } from "./authErrors";

/**
 * Cadastro: primeiro o Firebase Auth (que garante a unicidade do e-mail
 * com `auth/email-already-in-use`), depois o perfil e a conta inicial no
 * Firestore. Nenhum hash de senha é gerado ou gravado fora do Firebase
 * Auth (auditoria S1/S2). Se a criação do perfil falhar, a credencial
 * recém-criada é removida para não deixar conta órfã.
 */
export const registerController = async (
  name: string,
  email: string,
  password: string
) => {
  let credential;
  try {
    credential = await createUserWithEmailAndPassword(auth, email, password);
  } catch (error) {
    throw new Error(mapAuthError(error));
  }

  try {
    const userRepository = new UserRepositoryFirestore();
    const createUserUseCase = new CreateUserUseCase(userRepository);

    const accountRepository = new AccountRepositoryFirestore();
    const createAccountUseCase = new CreateAccountUsecase(accountRepository);
    const addAccountUseCase = new AddAccountUsecase(userRepository);

    const user = await createUserUseCase.execute({
      name,
      email,
      accountsIds: [],
      categoriesIds: [],
    });

    const account = await createAccountUseCase.execute({
      name: "Conta",
      balance: 0,
      transactionsIds: [],
      updatedAt: new Date(),
    });

    await addAccountUseCase.execute(user.id, account.id);

    return user;
  } catch {
    await deleteUser(credential.user).catch(() => undefined);
    throw new Error("Erro ao criar sua conta. Tente novamente.");
  }
};
