import { CreditCard } from "@/domain/entities/creditcard/CreditCard";
import { ICreditCard } from "@/domain/interfaces/creditcard/ICreditCard";
import { IRepository } from "@/domain/interfaces/repository/repository";
import { assertOwnership } from "../shared/ownership";

export class UpdateCreditCardUsecase {
  constructor(private readonly repo: IRepository<CreditCard>) {}

  async execute(
    userId: string,
    cardId: string,
    props: Partial<Omit<ICreditCard, "id" | "userId">>
  ): Promise<CreditCard> {
    const existing = await this.repo.findById(cardId);
    if (!existing) throw new Error("Cartão não encontrado");
    assertOwnership(existing.userId, userId, false, "Cartão");

    const updated = existing.update({ ...props, updatedAt: new Date() });
    await this.repo.update(cardId, updated);
    return updated;
  }
}
