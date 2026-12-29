import { Account } from "@/domain/entities/account/Account";
import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { User } from "@/domain/entities/user/User";
import {
  IBatchWriter,
  stageSave,
} from "@/domain/interfaces/repository/IBatchWriter";
import { IRepository } from "@/domain/interfaces/repository/repository";
import { roundMoney } from "@/utils/money";
import { assertOwnership } from "../shared/ownership";
import { TransactionsListByUserUsecase } from "../transaction/TransactionsListByUserUsecase";
import {
  AccountDiagnostic,
  BalanceDiagnosticUsecase,
} from "./BalanceDiagnosticUsecase";

export interface ReconcileResult extends AccountDiagnostic {
  /** true quando o cache gravado foi corrigido para o derivado. */
  reconciled: boolean;
}

/**
 * Reconciliação do cache de saldo com o ledger derivado.
 *
 * O saldo gravado (`account.balance`) é cache; a verdade são as
 * transações confirmadas (ver calculateAccountBalance). Quando os
 * dois divergem — cache corrompido por toggles concorrentes antigos,
 * por exemplo — esta operação regrava SÓ o cache com o valor
 * derivado. Não cria lançamento de ajuste: criar um faria o ledger
 * somar a diferença de novo e a divergência dobraria.
 *
 * Segurança:
 * - recalcula a partir de leitura fresca (contas, cartões e todas
 *   as transações do dono, incluindo legadas sem userId);
 * - trava otimista: `expectedStoredBalance` é o saldo que o
 *   diagnóstico mostrou; se o gravado mudou desde então (outro
 *   toggle no meio), aborta sem gravar e pede novo diagnóstico;
 * - a gravação roda em transação atômica relendo a conta, então um
 *   toggle concorrente ou entra antes (e a trava aborta) ou depois
 *   (e ajusta sobre o cache já reconciliado) — nunca é sobrescrito;
 * - idempotente: diferença zero não grava nada.
 *
 * Ressalva de migração: conta antiga cujo saldo inicial nunca virou
 * lançamento "Saldo inicial" tem derivado menor que o real; a UI
 * confirma com o usuário antes, deixando isso explícito.
 */
export class ReconcileAccountBalanceUsecase {
  constructor(
    private readonly accountRepository: IRepository<Account>,
    private readonly userRepository: IRepository<User>,
    private readonly transactionRepository: IRepository<Transaction>,
    private readonly creditCardRepository: IRepository<CreditCard>,
    private readonly batch: IBatchWriter
  ) {}

  async execute(
    userId: string,
    accountId: string,
    expectedStoredBalance: number
  ): Promise<ReconcileResult> {
    const accountData = await this.accountRepository.findById(accountId);
    if (!accountData) throw new Error("Conta não encontrada");
    const account = Account.fromData(accountData);

    const userData = await this.userRepository.findById(userId);
    if (!userData) throw new Error("Usuário não encontrado");
    const user = User.fromData(userData);
    assertOwnership(
      account.userId,
      userId,
      user.accountsIds.includes(accountId),
      "Conta"
    );

    const accounts = this.accountRepository.findByUserId
      ? await this.accountRepository.findByUserId(userId)
      : [account];
    const cards = this.creditCardRepository.findByUserId
      ? await this.creditCardRepository.findByUserId(userId)
      : [];
    const transactions = await new TransactionsListByUserUsecase(
      this.transactionRepository
    ).execute(
      userId,
      accounts.map((a) => a.id),
      cards.map((c) => c.id)
    );

    const [diagnostic] = new BalanceDiagnosticUsecase().execute(
      [account],
      transactions
    );

    if (roundMoney(diagnostic.storedBalance) !== roundMoney(expectedStoredBalance)) {
      throw new Error(
        "O saldo mudou desde o diagnóstico. Recalcule antes de corrigir."
      );
    }
    if (diagnostic.difference === 0) {
      return { ...diagnostic, reconciled: false };
    }

    const corrected = Account.fromData({
      ...account,
      userId: account.userId ?? userId,
    }).update({
      balance: diagnostic.calculatedBalance,
      updatedAt: new Date(),
    });

    if (this.batch.runAtomic && this.accountRepository.deserialize) {
      await this.batch.runAtomic(async (scope) => {
        const raw = await scope.get(
          this.accountRepository.collectionName,
          accountId
        );
        if (!raw) throw new Error("Conta não encontrada");
        const current = Account.fromData(
          this.accountRepository.deserialize!(raw)
        );
        if (roundMoney(current.balance) !== roundMoney(expectedStoredBalance)) {
          throw new Error(
            "O saldo mudou desde o diagnóstico. Recalcule antes de corrigir."
          );
        }
        // Preserva nome/vínculos vigentes; muda só o cache.
        const next = current.update({
          balance: diagnostic.calculatedBalance,
          updatedAt: new Date(),
        });
        scope.set(
          this.accountRepository.collectionName,
          accountId,
          this.accountRepository.serialize(
            Account.fromData({ ...next, userId: next.userId ?? userId })
          )
        );
      });
    } else {
      await this.batch.commit([stageSave(this.accountRepository, corrected)]);
    }

    return {
      ...diagnostic,
      storedBalance: diagnostic.calculatedBalance,
      difference: 0,
      reconciled: true,
    };
  }
}
