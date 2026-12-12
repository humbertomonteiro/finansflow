import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { IRepository } from "@/domain/interfaces/repository/repository";
import { User } from "@/domain/entities/user/User";

export class CreateCreditCardUsecase {
  constructor(
    private readonly repo: IRepository<CreditCard>,
    private readonly userRepository: IRepository<User>
  ) {}

  async execute(
    userId: string,
    props: Omit<ICreditCard, "id" | "userId">
  ): Promise<CreditCard> {
    const user = await this.userRepository.findById(userId);
    if (!user) throw new Error("User not found");

    const existing = this.repo.findByUserId
      ? await this.repo.findByUserId(userId)
      : [];
    if (existing.length >= 2) throw new Error("Limite de 2 cartões atingido");

    const card = CreditCard.create({ userId, ...props });
    await this.repo.save(card);
    return card;
  }
}
