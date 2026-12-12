import { IRepository } from "../../interfaces/repository/repository";
import {
  IBatchWriter,
  StagedWrite,
  stageDelete,
  stageSave,
} from "../../interfaces/repository/IBatchWriter";
import { Category } from "../../entities/category/Category";
import { User } from "../../entities/user/User";
import { Transaction } from "../../entities/transaction/Transaction";
import { Goal } from "../../entities/goal/Goal";
import { assertOwnership } from "../shared/ownership";

/**
 * Remove a categoria do dono sem deixar vínculos órfãos (B20):
 * transações do usuário que apontavam para ela passam a "sem
 * categoria" (`categoryId: ""`), metas da categoria são removidas
 * e o vínculo sai do perfil — tudo num único commit. Categorias
 * padrão do sistema não podem ser removidas.
 */
export class RemoveCategoryUsecase {
  constructor(
    private readonly categoryRepository: IRepository<Category>,
    private readonly userRepository: IRepository<User>,
    private readonly transactionRepository: IRepository<Transaction>,
    private readonly goalRepository: IRepository<Goal>,
    private readonly batch: IBatchWriter
  ) {}

  async execute(categoryId: string, userId: string): Promise<string> {
    const category = await this.categoryRepository.findById(categoryId);
    if (!category) throw new Error("Category not found");
    if (category.default) {
      throw new Error("Categorias padrão do sistema não podem ser removidas.");
    }

    const userData = await this.userRepository.findById(userId);
    if (!userData) throw new Error("User not found");
    const user = User.fromData(userData);

    assertOwnership(
      category.userId,
      userId,
      user.categoriesIds.includes(categoryId),
      "Categoria"
    );

    const writes: StagedWrite[] = [
      stageDelete(this.categoryRepository, categoryId),
      stageSave(this.userRepository, user.removeCategory(categoryId)),
    ];

    const userTransactions = this.transactionRepository.findByUserId
      ? await this.transactionRepository.findByUserId(userId)
      : [];
    for (const tx of userTransactions) {
      if (tx.categoryId === categoryId) {
        writes.push(
          stageSave(this.transactionRepository, tx.withCategoryId(""))
        );
      }
    }

    const userGoals = this.goalRepository.findByUserId
      ? await this.goalRepository.findByUserId(userId)
      : [];
    for (const goal of userGoals) {
      if (goal.categoryId === categoryId) {
        writes.push(stageDelete(this.goalRepository, goal.id));
      }
    }

    await this.batch.commit(writes);

    return `Category ${categoryId} removed successfully`;
  }
}
