import { auth } from "@/infra/services/firebaseConfig";

/**
 * UID do usuário autenticado (S3): os controllers derivam a
 * identidade da sessão do Firebase Auth, nunca de um parâmetro
 * solto vindo da UI.
 */
export function requireAuthUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Usuário não autenticado.");
  return uid;
}
