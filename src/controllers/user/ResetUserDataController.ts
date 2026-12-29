import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { CategoryRepositoryFirestore } from "@/infra/repositories/FirebaseCategoryRepository";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { GoalRepositoryFirestore } from "@/infra/repositories/FirebaseGoalRepository";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import {
  ResetProgress,
  ResetUserDataUsecase,
} from "@/domain/usecases/user/ResetUserDataUsecase";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

function makeUsecase() {
  return new ResetUserDataUsecase(
    new UserRepositoryFirestore(),
    new AccountRepositoryFirestore(),
    new TransactionRepositoryFirestore(),
    new CategoryRepositoryFirestore(),
    new CreditCardRepositoryFirestore(),
    new GoalRepositoryFirestore(),
    new InvestmentRepositoryFirestore(),
    new FirestoreBatchWriter()
  );
}

/** Contagem do que o "Começar do zero" apagaria (escopo na tela). */
export const resetInventoryController = async () =>
  makeUsecase().inventory(requireAuthUid());

/** Backup JSON de todos os dados financeiros, para baixar antes. */
export const exportResetBackupController = async () =>
  makeUsecase().exportBackup(requireAuthUid());

/**
 * Apaga todos os dados financeiros do usuário logado e restaura a
 * conta inicial. Identidade vem da sessão (requireAuthUid), nunca
 * de parâmetro da UI.
 */
export const resetUserDataController = async (
  onProgress?: (progress: ResetProgress) => void
) => makeUsecase().execute(requireAuthUid(), onProgress);
