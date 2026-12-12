import { auth } from "@/infra/services/firebaseConfig";
import { sendPasswordResetEmail } from "firebase/auth";
import { getAuthErrorCode, mapAuthError } from "./authErrors";

/**
 * Envia o e-mail de recuperação de senha do Firebase Auth.
 *
 * Para não vazar se um e-mail está cadastrado, `auth/user-not-found` é
 * tratado como sucesso: a interface sempre mostra a mesma mensagem
 * genérica ("se houver uma conta...").
 */
export const passwordResetController = async (
  email: string
): Promise<void> => {
  const normalizedEmail = email.trim();
  if (!normalizedEmail) {
    throw new Error("Informe um e-mail válido.");
  }

  try {
    await sendPasswordResetEmail(auth, normalizedEmail);
  } catch (error) {
    if (getAuthErrorCode(error) === "auth/user-not-found") {
      return;
    }
    throw new Error(mapAuthError(error));
  }
};
