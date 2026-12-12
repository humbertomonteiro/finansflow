import { IUser } from "@/domain/interfaces/user/IUser";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { auth } from "../../infra/services/firebaseConfig";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { mapAuthError } from "./authErrors";

/**
 * Login somente via Firebase Auth.
 *
 * A credencial é validada pelo Firebase Auth e o perfil é carregado
 * depois, já autenticado, direto por `users/{uid}` (S3+S5) — sem
 * query por e-mail e sem leitura pré-autenticação da coleção `users`.
 */
export const loginController = async (
  email: string,
  password: string
): Promise<IUser> => {
  let credential;
  try {
    credential = await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    throw new Error(mapAuthError(error));
  }

  const repository = new UserRepositoryFirestore();
  const user = await repository.findById(credential.user.uid);

  if (!user) {
    // Credencial válida, mas sem perfil em users/{uid}: encerra a sessão
    // para não deixar o app em estado inconsistente. Contas criadas
    // antes da migração para UID precisam rodar
    // scripts/migrate-to-uid.mjs antes do deploy deste código.
    await signOut(auth).catch(() => undefined);
    throw new Error(
      "Perfil não encontrado para esta conta. Entre em contato com o suporte."
    );
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    accountsIds: user.accountsIds,
    categoriesIds: user.categoriesIds,
  };
};
