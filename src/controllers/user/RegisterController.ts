import { RegisterUserUseCase } from "@/domain/usecases/user/RegisterUserUseCase";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { auth } from "@/infra/services/firebaseConfig";
import { createUserWithEmailAndPassword, deleteUser } from "firebase/auth";
import { mapAuthError } from "./authErrors";

/**
 * Cadastro: primeiro o Firebase Auth (que garante a unicidade do e-mail
 * com `auth/email-already-in-use`), depois o perfil em `users/{uid}` e
 * a conta inicial num único commit atômico (B6). Nenhum hash de senha
 * é gerado ou gravado fora do Firebase Auth. Se a criação do perfil
 * falhar, a credencial recém-criada é removida para não deixar conta
 * órfã.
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
    const registerUserUseCase = new RegisterUserUseCase(
      new UserRepositoryFirestore(),
      new AccountRepositoryFirestore(),
      new FirestoreBatchWriter()
    );

    const user = await registerUserUseCase.execute({
      uid: credential.user.uid,
      name,
      email,
    });

    return user;
  } catch {
    await deleteUser(credential.user).catch(() => undefined);
    throw new Error("Erro ao criar sua conta. Tente novamente.");
  }
};
