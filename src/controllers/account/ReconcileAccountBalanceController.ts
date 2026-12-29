import { AccountRepositoryFirestore } from "@/infra/repositories/FirebaseAccountRepository";
import { CreditCardRepositoryFirestore } from "@/infra/repositories/FirebaseCreditCardRepository";
import { FirestoreBatchWriter } from "@/infra/repositories/FirestoreBatchWriter";
import { TransactionRepositoryFirestore } from "@/infra/repositories/FirebaseTransactionRepository";
import { UserRepositoryFirestore } from "@/infra/repositories/FirebaseUserRepository";
import {
  ReconcileAccountBalanceUsecase,
  ReconcileMode,
} from "@/domain/usecases/account/ReconcileAccountBalanceUsecase";
import { requireAuthUid } from "@/controllers/shared/requireAuthUid";

/**
 * Corrige o cache de saldo da conta para o valor derivado das
 * transações confirmadas (diagnóstico de saldo). Não cria
 * lançamento: o ledger já contém a verdade.
 */
export const reconcileAccountBalanceController = async (
  accountId: string,
  expectedStoredBalance: number,
  mode: ReconcileMode = "cache",
  targetBalance?: number
) => {
  if (!accountId) throw new Error("accountId é obrigatório");
  if (!Number.isFinite(expectedStoredBalance)) {
    throw new Error("Saldo esperado inválido");
  }
  const usecase = new ReconcileAccountBalanceUsecase(
    new AccountRepositoryFirestore(),
    new UserRepositoryFirestore(),
    new TransactionRepositoryFirestore(),
    new CreditCardRepositoryFirestore(),
    new FirestoreBatchWriter()
  );
  return usecase.execute(requireAuthUid(), accountId, expectedStoredBalance, mode, targetBalance);
};
