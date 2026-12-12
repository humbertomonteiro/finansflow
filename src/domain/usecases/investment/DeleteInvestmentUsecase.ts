import { IRepository } from "@/domain/interfaces/repository/repository";
import { Investment } from "@/domain/entities/investment/Investment";
import { assertOwnership } from "../shared/ownership";

export class DeleteInvestmentUsecase {
  constructor(private readonly repo: IRepository<Investment>) {}

  async execute(userId: string, investmentId: string): Promise<void> {
    const existing = await this.repo.findById(investmentId);
    if (!existing) throw new Error("Investimento não encontrado");
    assertOwnership(existing.userId, userId, false, "Investimento");

    await this.repo.delete(investmentId);
  }
}
