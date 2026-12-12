/**
 * Validação de propriedade nos usecases (auditoria S3).
 *
 * As regras do Firestore são a barreira principal, mas os usecases
 * também conferem o dono: um usuário nunca lê/altera dados de outro,
 * mesmo que um ID seja conhecido. Documentos legados sem `userId`
 * (anteriores à migração para UID) são aceitos apenas quando o
 * vínculo legado comprova a propriedade (ex.: id presente em
 * `users.accountsIds`); depois da migração, todo documento tem
 * `userId` e o caminho legado deixa de ser exercido.
 */
export class OwnershipError extends Error {
  constructor(message = "Você não tem acesso a este recurso.") {
    super(message);
    this.name = "OwnershipError";
  }
}

export function assertOwnership(
  ownerId: string | undefined,
  userId: string,
  legacyOwned: boolean,
  resourceLabel: string
): void {
  if (!userId) {
    throw new OwnershipError("Usuário não autenticado.");
  }
  if (ownerId !== undefined) {
    if (ownerId !== userId) {
      throw new OwnershipError(
        `${resourceLabel} pertence a outro usuário.`
      );
    }
    return;
  }
  if (!legacyOwned) {
    throw new OwnershipError(`${resourceLabel} pertence a outro usuário.`);
  }
}
