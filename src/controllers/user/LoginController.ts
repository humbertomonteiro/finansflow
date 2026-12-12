import { IUser } from "@/domain/interfaces/user/IUser";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { auth } from "../../infra/services/firebaseConfig";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { mapAuthError } from "./authErrors";

/**
 * Login somente via Firebase Auth.
 *
 * Antes, o login lia o documento do usuário no Firestore e comparava um
 * hash bcrypt antes de autenticar — o que exigia leitura pública da
 * coleção `users` e expunha e-mails e hashes (auditoria S1). Agora a
 * credencial é validada pelo Firebase Auth e o perfil é carregado depois,
 * já autenticado.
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
  const user = await repository.findByEmail(credential.user.email ?? email);

  if (!user) {
    // Credencial válida, mas sem perfil no Firestore: encerra a sessão
    // para não deixar o app em estado inconsistente.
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
