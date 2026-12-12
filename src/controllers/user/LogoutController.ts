import { signOut } from "firebase/auth";
import { auth } from "../../infra/services/firebaseConfig";

export const logoutController = async () => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error(error);
    throw new Error("Erro ao sair. Tente novamente.");
  }
};
