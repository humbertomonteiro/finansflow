import { IRepository } from "../../interfaces/repository/repository";
import {
  IBatchWriter,
  StagedWrite,
  stageSave,
} from "../../interfaces/repository/IBatchWriter";
import { ITransaction } from "../../interfaces/transaction/ITransaction";
import { Transaction } from "../../entities/transaction/Transaction";
import { Account } from "../../entities/account/Account";
import { Category } from "../../entities/category/Category";
import { CreditCard } from "../../entities/creditcard/CreditCard";
import { User } from "../../entities/user/User";
import { TransactionTypes } from "../../enums/transaction/TransactionTypes";
import { OwnershipError } from "../shared/ownership";
import { loadOwnedAccount } from "./transactionOwnership";

/**
 * Cria uma transação do dono (S3/B20): conta, cartão e categoria são
 * validados (existência + propriedade) ANTES de qualquer escrita, e
 * a transação + vínculo na conta nascem num único commit — sem
 * gravação dupla nem transação órfã quando a conta não existe.
 */
export class CreateTransactionUsecase {
  constructor(
    private readonly transactionRepository: IRepository<Transaction>,
    private readonly accountRepository: IRepository<Account>,
    private readonly batch: IBatchWriter,
    private readonly categoryRepository?: IRepository<Category>,
    private readonly creditCardRepository?: IRepository<CreditCard>,
    private readonly userRepository?: IRepository<User>
  ) {}

  async execute(
    userId: string,
    transaction: Omit<ITransaction, "id" | "paymentHistory" | "userId">
  ): Promise<Transaction> {
    const newTransaction = Transaction.create({ ...transaction, userId });
    const writes: StagedWrite[] = [];

    if (newTransaction.creditCardId) {
      if (!this.creditCardRepository) {
        throw new Error("Repositório de cartões não configurado");
      }
      const card = await this.creditCardRepository.findById(
        newTransaction.creditCardId
      );
      if (!card) throw new Error("Cartão não encontrado");
      if (card.userId !== userId) {
        throw new OwnershipError("Cartão pertence a outro usuário.");
      }
    } else if (newTransaction.accountId) {
      const account = await loadOwnedAccount(
        this.accountRepository,
        newTransaction.accountId,
        userId,
        this.userRepository
      );
      writes.push(
        stageSave(this.accountRepository, account.addTransaction(newTransaction.id))
      );
    }

    if (newTransaction.type === TransactionTypes.TRANSFER) {
      // Destino também precisa existir e ser do usuário (B20).
      await loadOwnedAccount(
        this.accountRepository,
        newTransaction.targetAccountId!,
        userId,
        this.userRepository
      );
    }

    if (newTransaction.invoiceCardId) {
      if (!this.creditCardRepository) {
        throw new Error("Repositório de cartões não configurado");
      }
      const card = await this.creditCardRepository.findById(
        newTransaction.invoiceCardId
      );
      if (!card) throw new Error("Cartão da fatura não encontrado");
      if (card.userId !== userId) {
        throw new OwnershipError("Cartão pertence a outro usuário.");
      }
    }

    if (newTransaction.categoryId && this.categoryRepository) {
      const category = await this.categoryRepository.findById(
        newTransaction.categoryId
      );
      if (!category) throw new Error("Categoria não encontrada");
      if (!category.default && category.userId !== undefined && category.userId !== userId) {
        throw new OwnershipError("Categoria pertence a outro usuário.");
      }
    }

    writes.push(stageSave(this.transactionRepository, newTransaction));
    await this.batch.commit(writes);
    return newTransaction;
  }
}
