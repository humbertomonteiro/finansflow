import { IRepository } from "@/domain/interfaces/repository/repository";
import { ITransaction } from "@/domain/interfaces/transaction/ITransaction";
import { Transaction } from "@/domain/entities/transaction/Transaction";
import { TransactionTypes } from "@/domain/enums/transaction/TransactionTypes";
import { TransactionKind } from "@/domain/enums/transaction/TransactionKind";
import { Account } from "@/domain/entities/account/Account";

export interface SettleResult {
  updatedTx: ITransaction;
  settlementTx: ITransaction;
}

export class SettleInstallmentsUseCase {
  constructor(
    private readonly transactionRepository: IRepository<ITransaction>,
    private readonly accountRepository: IRepository<Account>
  ) {}

  async execute(
    transactionId: string,
    settlementAmount: number,
    payingAccountId: string
  ): Promise<SettleResult> {
    const data = await this.transactionRepository.findById(transactionId);
    if (!data) throw new Error("Transação não encontrada");

    if (data.kind !== TransactionKind.INSTALLMENT) {
      throw new Error("Somente transações parceladas podem ser quitadas");
    }

    // B3: validar TUDO antes de qualquer escrita. Antes, as parcelas eram
    // excluídas primeiro e um valor/conta inválidos deixavam a dívida
    // "quitada" sem débito.
    if (!Number.isFinite(settlementAmount) || settlementAmount <= 0) {
      throw new Error("Valor de quitação inválido");
    }

    if (
      data.type !== TransactionTypes.WITHDRAW &&
      data.type !== TransactionTypes.DEPOSIT
    ) {
      throw new Error(
        "Somente parcelamentos de receita ou despesa podem ser quitados"
      );
    }

    const excluded = new Set<number>(data.recurrence?.excludedInstallments ?? []);

    // Find remaining unpaid, non-excluded installments
    const remainingIndices: number[] = [];
    data.paymentHistory.forEach((p, i) => {
      const oneBasedIdx = i + 1;
      if (!p.isPaid && !excluded.has(oneBasedIdx)) {
        remainingIndices.push(oneBasedIdx);
      }
    });

    if (remainingIndices.length === 0) {
      throw new Error("Não há parcelas pendentes para quitar");
    }

    const accountData = await this.accountRepository.findById(payingAccountId);
    if (!accountData) throw new Error("Conta não encontrada");
    const account = Account.fromData(accountData);

    // Prepara todas as entidades em memória antes de escrever.
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const updatedOriginal: ITransaction = {
      ...data,
      recurrence: {
        ...data.recurrence,
        excludedInstallments: [...excluded, ...remainingIndices],
        endDate: yesterday,
      },
    };

    // A quitação respeita o tipo original: receita credita, despesa debita
    // (antes era sempre WITHDRAW, mesmo para parcelamento de receita).
    const settlementTx = Transaction.create({
      type: data.type,
      kind: TransactionKind.SIMPLE,
      description: `Quitação: ${data.description || "Parcelamento"}`,
      amount: settlementAmount,
      categoryId: data.categoryId,
      accountId: payingAccountId,
      dueDate: today,
      recurrence: {},
    });
    settlementTx.paymentHistory[0].isPaid = true;
    settlementTx.paymentHistory[0].paidAt = today;
    settlementTx.paymentHistory[0].paidAccountId = payingAccountId;

    const balanceDelta =
      data.type === TransactionTypes.DEPOSIT
        ? settlementAmount
        : -settlementAmount;
    const updatedAccount = account.update({
      balance: account.balance + balanceDelta,
    });

    // Escrita em ordem segura com compensação: se qualquer passo falhar,
    // desfaz o que já foi gravado para não deixar estado parcial. A
    // atomicidade real via writeBatch/transação do Firestore é a próxima
    // etapa (ver B6 no relatório de auditoria).
    let settlementSaved = false;
    let accountUpdated = false;
    try {
      await this.transactionRepository.save(settlementTx);
      settlementSaved = true;

      await this.accountRepository.update(payingAccountId, updatedAccount);
      accountUpdated = true;

      const updatedTx = await this.transactionRepository.update(
        transactionId,
        updatedOriginal
      );

      return { updatedTx, settlementTx };
    } catch (error) {
      if (accountUpdated) {
        try {
          await this.accountRepository.update(payingAccountId, account);
        } catch {
          // Compensação best-effort: o erro original é o que importa.
        }
      }
      if (settlementSaved) {
        try {
          await this.transactionRepository.delete(settlementTx.id);
        } catch {
          // idem
        }
      }
      throw error;
    }
  }
}
