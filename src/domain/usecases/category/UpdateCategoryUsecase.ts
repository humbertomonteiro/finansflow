import { IRepository } from "../../interfaces/repository/repository";
import { Category } from "../../entities/category/Category";
import { User } from "../../entities/user/User";

export class UpdateCategoryUsecase {
  constructor(
    private readonly categoryRepository: IRepository<Category>,
    private readonly userRepository: IRepository<User>
  ) {}

  async execute(
    categoryId: string,
    userId: string,
    categoryData: Category
  ): Promise<Category> {
    const existingCategory =
      await this.categoryRepository.findById(categoryId);
    if (!existingCategory) throw new Error("Category not found");

    const user = await this.userRepository.findById(userId);
    if (!user) throw new Error("User not found");

    // Antes, o parâmetro era sombreado pela categoria buscada e o update
    // aplicava os dados antigos sobre si mesmos (nenhuma alteração).
    const updatedCategory = existingCategory.update(categoryData);
    await this.categoryRepository.update(categoryId, updatedCategory);

    return updatedCategory;
  }
}
