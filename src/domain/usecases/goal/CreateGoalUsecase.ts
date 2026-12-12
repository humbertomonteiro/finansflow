import { Goal } from "../../entities/goal/Goal";
import { IRepository } from "../../interfaces/repository/repository";
import { Category } from "../../entities/category/Category";
import { User } from "../../entities/user/User";
import { assertOwnership } from "../shared/ownership";

/**
 * Cria a meta mensal de uma categoria do dono. Valida a categoria
 * (existe e é do usuário ou padrão do sistema) e impede duas metas
 * para a mesma categoria (o limite seria somado em dobro).
 */
export class CreateGoalUsecase {
  constructor(
    private readonly goalRepository: IRepository<Goal>,
    private readonly categoryRepository: IRepository<Category>,
    private readonly userRepository: IRepository<User>
  ) {}

  async execute(
    userId: string,
    categoryId: string,
    monthlyLimit: number
  ): Promise<Goal> {
    const user = await this.userRepository.findById(userId);
    if (!user) throw new Error("User not found");

    const category = await this.categoryRepository.findById(categoryId);
    if (!category) throw new Error("Categoria não encontrada.");
    if (!category.default) {
      assertOwnership(
        category.userId,
        userId,
        user.categoriesIds.includes(categoryId),
        "Categoria"
      );
    }

    const existingGoals = this.goalRepository.findByUserId
      ? await this.goalRepository.findByUserId(userId)
      : [];
    if (existingGoals.some((goal) => goal.categoryId === categoryId)) {
      throw new Error("Já existe uma meta para esta categoria.");
    }

    const goal = Goal.create({ userId, categoryId, monthlyLimit });
    return await this.goalRepository.save(goal);
  }
}
