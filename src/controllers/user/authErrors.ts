/**
 * Traduz erros do Firebase Auth para mensagens em pt-BR seguras para o
 * usuário: sem vazar códigos técnicos nem confirmar se um e-mail existe.
 */
export function getAuthErrorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    return String((error as { code?: unknown }).code ?? "");
  }
  return "";
}

export function mapAuthError(error: unknown): string {
  switch (getAuthErrorCode(error)) {
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "E-mail ou senha incorretos.";
    case "auth/email-already-in-use":
      return "Este e-mail já está cadastrado. Faça login ou recupere sua senha.";
    case "auth/invalid-email":
      return "Informe um e-mail válido.";
    case "auth/weak-password":
      return "A senha deve ter pelo menos 8 caracteres.";
    case "auth/too-many-requests":
      return "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
    case "auth/network-request-failed":
      return "Falha de conexão. Verifique sua internet e tente novamente.";
    case "auth/user-disabled":
      return "Esta conta foi desativada.";
    default:
      return "Algo deu errado. Tente novamente.";
  }
}
