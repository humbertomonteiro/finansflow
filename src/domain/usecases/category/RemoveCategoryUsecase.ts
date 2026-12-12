import { IRepository } from "../../interfaces/repository/repository";
import { Category } from "../../entities/category/Category";
import { User } from "../../entities/user/User";

export class RemoveCategoryUsecase {
  constructor(
    private readonly categoryRepository: IRepository<Category>,
    private readonly userRepository: IRepository<User>
  ) {}

  /**
   * Remove a categoria e o vínculo no documento do dono.
   *
   * O dono é localizado por ID (`userId` informado ou `category.userId`),
   * sem varrer a coleção `users` inteira (auditoria S2). A varredura
   * continua apenas como fallback para categorias antigas sem `userId`.
   */
  async execute(categoryId: string, userId?: string): Promise<string> {
    const category = await this.categoryRepository.findById(categoryId);
    if (!category) throw new Error("Category not found");

    const ownerId = userId ?? category.userId;
    const user = ownerId
      ? await this.userRepository.findById(ownerId)
      : (await this.userRepository.findAll()).find((u) =>
          u.categoriesIds.includes(categoryId)
        );

    if (user && user.categoriesIds.includes(categoryId)) {
      const updatedUser = user.removeCategory(categoryId);
      await this.userRepository.update(user.id, updatedUser);
    }

    await this.categoryRepository.delete(categoryId);

    return `Category ${categoryId} removed successfully`;
  }
}
