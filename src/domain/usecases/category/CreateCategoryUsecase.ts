import { ICategory } from "../../interfaces/category/ICategory";
import { IRepository } from "../../interfaces/repository/repository";
import {
  IBatchWriter,
  stageSave,
} from "../../interfaces/repository/IBatchWriter";
import { Category } from "../../entities/category/Category";
import { User } from "../../entities/user/User";

const MAX_CATEGORIES = 25;

/**
 * Cria a categoria do dono num único commit (categoria + vínculo em
 * `users.categoriesIds`). O limite conta as categorias próprias por
 * query `userId` (categorias padrão do sistema não contam).
 */
export class CreateCategoryUsecase {
  constructor(
    private readonly categoryRepository: IRepository<Category>,
    private readonly userRepository: IRepository<User>,
    private readonly batch: IBatchWriter
  ) {}

  async execute(
    userId: string,
    categoryData: Pick<ICategory, "name" | "description">
  ): Promise<Category> {
    const userData = await this.userRepository.findById(userId);
    if (!userData) throw new Error("User not found");
    const user = User.fromData(userData);

    const own = this.categoryRepository.findByUserId
      ? await this.categoryRepository.findByUserId(userId)
      : [];
    const ownIds = new Set(own.map((c) => c.id));
    const legacyCount = user.categoriesIds.filter(
      (id) => !ownIds.has(id)
    ).length;
    if (own.length + legacyCount >= MAX_CATEGORIES) {
      throw new Error(`User already has ${MAX_CATEGORIES} categories`);
    }

    const newCategory = Category.create({
      ...categoryData,
      userId,
    });

    const updatedUser = user.addCategory(newCategory.id);

    await this.batch.commit([
      stageSave(this.categoryRepository, newCategory),
      stageSave(this.userRepository, updatedUser),
    ]);

    return newCategory;
  }
}
